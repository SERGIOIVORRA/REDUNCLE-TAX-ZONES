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
const { isEncryptedToken } = await importAppModule(
  "./app/token-encryption.server.js",
);

const prisma = new PrismaClient();
const sessionStorage = new EncryptedSessionStorage(prisma);

test.after(async () => {
  await prisma.$disconnect();
  cleanupTempDatabase(tempDb.directory);
});

test("stores access and refresh tokens encrypted and decrypts them on read", async () => {
  const session = new Session({
    id: "offline_encrypted.myshopify.com",
    shop: "encrypted.myshopify.com",
    state: "state",
    isOnline: false,
    accessToken: "shpat_access_token_plain",
    refreshToken: "refresh_token_plain",
    expires: new Date(Date.now() + 60 * 60 * 1000),
    refreshTokenExpires: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  });

  await sessionStorage.storeSession(session);

  const raw = await prisma.session.findUnique({ where: { id: session.id } });
  assert.equal(isEncryptedToken(raw.accessToken), true);
  assert.equal(isEncryptedToken(raw.refreshToken), true);
  assert.equal(raw.accessToken.includes("shpat_access_token_plain"), false);
  assert.equal(raw.refreshToken.includes("refresh_token_plain"), false);

  const loaded = await sessionStorage.loadSession(session.id);
  assert.equal(loaded.accessToken, "shpat_access_token_plain");
  assert.equal(loaded.refreshToken, "refresh_token_plain");
});

test("loads a legacy unencrypted session and encrypts it on the next read", async () => {
  await prisma.session.create({
    data: {
      id: "offline_legacy.myshopify.com",
      shop: "legacy.myshopify.com",
      state: "legacy-state",
      isOnline: false,
      accessToken: "shpat_legacy_plain",
      refreshToken: "legacy_refresh_plain",
    },
  });

  const loaded = await sessionStorage.loadSession(
    "offline_legacy.myshopify.com",
  );

  assert.equal(loaded.accessToken, "shpat_legacy_plain");
  assert.equal(loaded.refreshToken, "legacy_refresh_plain");

  const raw = await prisma.session.findUnique({
    where: { id: "offline_legacy.myshopify.com" },
  });
  assert.equal(isEncryptedToken(raw.accessToken), true);
  assert.equal(isEncryptedToken(raw.refreshToken), true);
});
