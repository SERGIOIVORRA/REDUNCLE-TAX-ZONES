import prisma from "./db.server.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const REFRESH_TOKEN_RENEWAL_WINDOW_MS = 30 * DAY_MS;

const shopRefreshLocks = new Map();

function logRefresh(event, details) {
  console.log(`[token-refresh] ${event}`, details);
}

export function shouldRenewRefreshToken(session, now = Date.now()) {
  if (!session || session.isOnline || !session.refreshToken) {
    return false;
  }

  if (!session.refreshTokenExpires) {
    return true;
  }

  return session.refreshTokenExpires.getTime() - now <= REFRESH_TOKEN_RENEWAL_WINDOW_MS;
}

async function requestNewOfflineTokens(shop, refreshToken) {
  const apiKey = process.env.SHOPIFY_API_KEY;
  const apiSecret = process.env.SHOPIFY_API_SECRET;

  if (!apiKey || !apiSecret) {
    throw new Error("Shopify API credentials are not configured.");
  }

  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: apiKey,
      client_secret: apiSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error("Shopify token refresh failed.");
    error.status = response.status;
    error.shopifyError = payload.error || "unknown";
    throw error;
  }

  if (!payload.access_token || !payload.refresh_token) {
    throw new Error("Shopify token refresh response was incomplete.");
  }

  return payload;
}

export async function refreshOfflineSessionTokens(sessionStorage, session) {
  const shop = session.shop;

  if (shopRefreshLocks.has(shop)) {
    return shopRefreshLocks.get(shop);
  }

  const refreshPromise = (async () => {
    const currentSession = (await sessionStorage.loadSession(session.id)) || session;

    if (!currentSession.refreshToken) {
      throw new Error("Offline session has no refresh token.");
    }

    const payload = await requestNewOfflineTokens(
      shop,
      currentSession.refreshToken,
    );

    currentSession.accessToken = payload.access_token;
    currentSession.refreshToken = payload.refresh_token;
    currentSession.scope = payload.scope || currentSession.scope;

    if (payload.expires_in) {
      currentSession.expires = new Date(Date.now() + payload.expires_in * 1000);
    }

    if (payload.refresh_token_expires_in) {
      currentSession.refreshTokenExpires = new Date(
        Date.now() + payload.refresh_token_expires_in * 1000,
      );
    }

    await sessionStorage.storeSession(currentSession);

    logRefresh("renewed", {
      shop,
      sessionId: currentSession.id,
      expires: currentSession.expires?.toISOString() || null,
      refreshTokenExpires:
        currentSession.refreshTokenExpires?.toISOString() || null,
    });

    return currentSession;
  })().finally(() => {
    shopRefreshLocks.delete(shop);
  });

  shopRefreshLocks.set(shop, refreshPromise);
  return refreshPromise;
}

export async function refreshExpiringOfflineTokens(sessionStorage, now = Date.now()) {
  const offlineSessions = await prisma.session.findMany({
    where: { isOnline: false },
    select: { id: true, shop: true },
  });

  const results = {
    checked: offlineSessions.length,
    renewed: 0,
    skipped: 0,
    failed: 0,
  };

  for (const row of offlineSessions) {
    try {
      const session = await sessionStorage.loadSession(row.id);

      if (!shouldRenewRefreshToken(session, now)) {
        results.skipped += 1;
        continue;
      }

      await refreshOfflineSessionTokens(sessionStorage, session);
      results.renewed += 1;
    } catch (error) {
      results.failed += 1;
      logRefresh("failed", {
        shop: row.shop,
        sessionId: row.id,
        status: error.status || null,
        reason: error.shopifyError || error.message,
      });
    }
  }

  logRefresh("daily-run-complete", results);
  return results;
}

export function startTokenRefreshScheduler(sessionStorage) {
  if (globalThis.__reduncleTokenRefreshSchedulerStarted) {
    return;
  }

  if (process.env.NODE_ENV === "test" || process.env.TOKEN_REFRESH_SCHEDULER === "off") {
    return;
  }

  globalThis.__reduncleTokenRefreshSchedulerStarted = true;

  const run = () => {
    refreshExpiringOfflineTokens(sessionStorage).catch((error) => {
      logRefresh("scheduler-error", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    });
  };

  setTimeout(run, 30 * 1000);
  setInterval(run, DAY_MS);

  logRefresh("scheduler-started", {
    intervalHours: 24,
    renewalWindowDays: 30,
  });
}
