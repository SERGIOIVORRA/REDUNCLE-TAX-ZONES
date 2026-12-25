import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const TEST_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

export function createTempDatabase() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "rtz-test-"));
  const databaseFile = path.join(directory, "test.sqlite");
  const databaseUrl = `file:${databaseFile.replace(/\\/g, "/")}`;

  process.env.NODE_ENV = "test";
  process.env.TOKEN_REFRESH_SCHEDULER = "off";
  process.env.TOKEN_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
  process.env.DATABASE_URL = databaseUrl;
  process.env.SHOPIFY_API_KEY = "test-api-key";
  process.env.SHOPIFY_API_SECRET = "test-api-secret";

  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: process.env,
  });

  return { directory, databaseFile, databaseUrl };
}

export function cleanupTempDatabase(directory) {
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch {
    // Windows can keep SQLite files locked briefly after disconnect.
  }
}

export async function importAppModule(relativePath) {
  const absolutePath = path.resolve(relativePath);
  return import(pathToFileURL(absolutePath).href);
}
