import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { Session } from "@shopify/shopify-app-react-router/server";
import {
  cleanupTempDatabase,
  createTempDatabase,
  importAppModule,
} from "./helpers.mjs";

const tempDb = createTempDatabase();
const { EncryptedSessionStorage } = await importAppModule(
  "./app/encrypted-session-storage.server.js",
);
const {
  refreshExpiringOfflineTokens,
  refreshOfflineSessionTokens,
  shouldRenewRefreshToken,
} = await importAppModule("./app/token-refresh.server.js");
const { isEncryptedToken } = await importAppModule(
  "./app/token-encryption.server.js",
);

const prisma = new PrismaClient();
const sessionStorage = new EncryptedSessionStorage(prisma);
const { default: appPrisma } = await importAppModule("./app/db.server.js");

function createOfflineSession({
  shop,
  refreshTokenExpires,
  refreshToken = "refresh_token_original",
}) {
  return new Session({
    id: `offline_${shop}`,
    shop,
    state: "",
    isOnline: false,
    accessToken: "access_token_original",
    refreshToken,
    expires: new Date(Date.now() - 60 * 1000),
    refreshTokenExpires,
  });
}

test.after(async () => {
  await prisma.$disconnect();
  await appPrisma.$disconnect();
  cleanupTempDatabase(tempDb.directory);
});

test("renews refresh tokens that expire within 30 days", () => {
  const soon = createOfflineSession({
    shop: "soon.myshopify.com",
    refreshTokenExpires: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
  });
  const later = createOfflineSession({
    shop: "later.myshopify.com",
    refreshTokenExpires: new Date(Date.now() + 80 * 24 * 60 * 60 * 1000),
  });

  assert.equal(shouldRenewRefreshToken(soon), true);
  assert.equal(shouldRenewRefreshToken(later), false);
});

test("saves the new access token and refresh token after renewal", async () => {
  const session = createOfflineSession({
    shop: "renew.myshopify.com",
    refreshTokenExpires: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
  });
  await sessionStorage.storeSession(session);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        access_token: "access_token_renewed",
        refresh_token: "refresh_token_renewed",
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
        scope: "write_products",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  try {
    await refreshOfflineSessionTokens(sessionStorage, session);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const loaded = await sessionStorage.loadSession(session.id);
  assert.equal(loaded.accessToken, "access_token_renewed");
  assert.equal(loaded.refreshToken, "refresh_token_renewed");

  const raw = await prisma.session.findUnique({ where: { id: session.id } });
  assert.equal(isEncryptedToken(raw.accessToken), true);
  assert.equal(isEncryptedToken(raw.refreshToken), true);
});

test("does not refresh the same shop twice at the same time", async () => {
  const session = createOfflineSession({
    shop: "lock.myshopify.com",
    refreshTokenExpires: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
  });
  await sessionStorage.storeSession(session);

  let fetchCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 50));
    return new Response(
      JSON.stringify({
        access_token: "access_token_locked",
        refresh_token: "refresh_token_locked",
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  try {
    await Promise.all([
      refreshOfflineSessionTokens(sessionStorage, session),
      refreshOfflineSessionTokens(sessionStorage, session),
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(fetchCalls, 1);
});

test("daily job renews only shops close to refresh-token expiry", async () => {
  await sessionStorage.storeSession(
    createOfflineSession({
      shop: "daily-soon.myshopify.com",
      refreshTokenExpires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    }),
  );
  await sessionStorage.storeSession(
    createOfflineSession({
      shop: "daily-later.myshopify.com",
      refreshTokenExpires: new Date(Date.now() + 80 * 24 * 60 * 60 * 1000),
    }),
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url).includes("daily-soon.myshopify.com"), true);
    return new Response(
      JSON.stringify({
        access_token: "access_token_daily",
        refresh_token: "refresh_token_daily",
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  try {
    const results = await refreshExpiringOfflineTokens(sessionStorage);
    assert.equal(results.renewed >= 1, true);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const renewed = await sessionStorage.loadSession(
    "offline_daily-soon.myshopify.com",
  );
  const skipped = await sessionStorage.loadSession(
    "offline_daily-later.myshopify.com",
  );

  assert.equal(renewed.refreshToken, "refresh_token_daily");
  assert.equal(skipped.refreshToken, "refresh_token_original");
});

test("does not write tokens to logs during renewal", async () => {
  const session = createOfflineSession({
    shop: "logs.myshopify.com",
    refreshTokenExpires: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    refreshToken: "refresh_token_secret_value",
  });
  await sessionStorage.storeSession(session);

  const messages = [];
  const originalLog = console.log;
  const originalFetch = globalThis.fetch;
  console.log = (...args) => {
    messages.push(
      args
        .map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))
        .join(" "),
    );
  };
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        access_token: "access_token_secret_value",
        refresh_token: "refresh_token_secret_renewed",
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  try {
    await refreshOfflineSessionTokens(sessionStorage, session);
  } finally {
    console.log = originalLog;
    globalThis.fetch = originalFetch;
  }

  const joined = messages.join("\n");
  assert.equal(joined.includes("access_token_secret_value"), false);
  assert.equal(joined.includes("refresh_token_secret_value"), false);
  assert.equal(joined.includes("refresh_token_secret_renewed"), false);
  assert.equal(joined.includes("logs.myshopify.com"), true);
});
