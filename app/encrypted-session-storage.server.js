import { Session } from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
} from "./token-encryption.server.js";

function cloneSession(session) {
  return new Session(session.toObject());
}

function encryptSessionTokens(session) {
  const encryptedSession = cloneSession(session);

  if (encryptedSession.accessToken) {
    encryptedSession.accessToken = encryptToken(encryptedSession.accessToken);
  }

  if (encryptedSession.refreshToken) {
    encryptedSession.refreshToken = encryptToken(encryptedSession.refreshToken);
  }

  return encryptedSession;
}

function decryptSessionTokens(session) {
  const decryptedSession = cloneSession(session);
  let needsMigration = false;

  if (decryptedSession.accessToken) {
    needsMigration =
      needsMigration || !isEncryptedToken(session.accessToken);
    decryptedSession.accessToken = decryptToken(decryptedSession.accessToken);
  }

  if (decryptedSession.refreshToken) {
    needsMigration =
      needsMigration || !isEncryptedToken(session.refreshToken);
    decryptedSession.refreshToken = decryptToken(decryptedSession.refreshToken);
  }

  return { session: decryptedSession, needsMigration };
}

export class EncryptedSessionStorage {
  constructor(prisma) {
    this.inner = new PrismaSessionStorage(prisma);
  }

  async storeSession(session) {
    return this.inner.storeSession(encryptSessionTokens(session));
  }

  async loadSession(id) {
    const storedSession = await this.inner.loadSession(id);
    if (!storedSession) {
      return undefined;
    }

    const { session, needsMigration } = decryptSessionTokens(storedSession);

    if (needsMigration && process.env.TOKEN_ENCRYPTION_KEY) {
      await this.storeSession(session);
    }

    return session;
  }

  async deleteSession(id) {
    return this.inner.deleteSession(id);
  }

  async deleteSessions(ids) {
    return this.inner.deleteSessions(ids);
  }

  async findSessionsByShop(shop) {
    const sessions = await this.inner.findSessionsByShop(shop);
    const decryptedSessions = [];

    for (const storedSession of sessions) {
      const { session, needsMigration } = decryptSessionTokens(storedSession);
      if (needsMigration && process.env.TOKEN_ENCRYPTION_KEY) {
        await this.storeSession(session);
      }
      decryptedSessions.push(session);
    }

    return decryptedSessions;
  }

  async isReady() {
    return this.inner.isReady();
  }
}
