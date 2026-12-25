import assert from "node:assert/strict";
import test from "node:test";
import {
  TEST_ENCRYPTION_KEY,
  importAppModule,
} from "./helpers.mjs";

process.env.NODE_ENV = "test";
process.env.TOKEN_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;

const {
  decryptToken,
  encryptToken,
  isEncryptedToken,
} = await importAppModule("./app/token-encryption.server.js");

test("encrypts and decrypts a token with AES-256-GCM", () => {
  const plainText = "shpat_plain_access_token_example";
  const encrypted = encryptToken(plainText);

  assert.equal(isEncryptedToken(encrypted), true);
  assert.notEqual(encrypted, plainText);
  assert.equal(encrypted.includes(plainText), false);
  assert.equal(decryptToken(encrypted), plainText);
});

test("uses a different IV for each encryption", () => {
  const plainText = "shpua_refresh_token_example";
  const first = encryptToken(plainText);
  const second = encryptToken(plainText);

  assert.notEqual(first, second);
  assert.equal(decryptToken(first), plainText);
  assert.equal(decryptToken(second), plainText);
});

test("keeps legacy plaintext tokens readable", () => {
  const legacyToken = "shpat_legacy_unencrypted_token";

  assert.equal(isEncryptedToken(legacyToken), false);
  assert.equal(decryptToken(legacyToken), legacyToken);
});

test("does not re-encrypt an already encrypted token", () => {
  const encrypted = encryptToken("shpat_once");
  assert.equal(encryptToken(encrypted), encrypted);
});
