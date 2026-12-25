import crypto from "node:crypto";

export const ENCRYPTED_TOKEN_PREFIX = "enc:v1:";

const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function getEncryptionKey() {
  const rawKey = process.env.TOKEN_ENCRYPTION_KEY?.trim();

  if (!rawKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("TOKEN_ENCRYPTION_KEY is required in production.");
    }
    return null;
  }

  if (!/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).",
    );
  }

  const key = Buffer.from(rawKey, "hex");
  if (key.length !== KEY_LENGTH) {
    throw new Error("TOKEN_ENCRYPTION_KEY must decode to 32 bytes.");
  }

  return key;
}

export function isEncryptedToken(value) {
  return typeof value === "string" && value.startsWith(ENCRYPTED_TOKEN_PREFIX);
}

export function encryptToken(plainText) {
  if (plainText == null || plainText === "") {
    return plainText;
  }

  if (isEncryptedToken(plainText)) {
    return plainText;
  }

  const key = getEncryptionKey();
  if (!key) {
    return plainText;
  }

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plainText), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_TOKEN_PREFIX}${Buffer.concat([iv, authTag, encrypted]).toString("base64")}`;
}

export function decryptToken(value) {
  if (value == null || value === "") {
    return value;
  }

  if (!isEncryptedToken(value)) {
    return value;
  }

  const key = getEncryptionKey();
  if (!key) {
    throw new Error("TOKEN_ENCRYPTION_KEY is required to decrypt stored tokens.");
  }

  const payload = Buffer.from(value.slice(ENCRYPTED_TOKEN_PREFIX.length), "base64");
  if (payload.length <= IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("Encrypted token payload is invalid.");
  }

  const iv = payload.subarray(0, IV_LENGTH);
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const encrypted = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8",
  );
}
