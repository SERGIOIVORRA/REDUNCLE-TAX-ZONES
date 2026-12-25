import fs from "node:fs";
import path from "node:path";

const isProduction = process.env.NODE_ENV === "production";
const persistentDiskPath = process.env.PERSISTENT_DISK_PATH?.trim();

function fail(message) {
  console.error(`[storage] ${message}`);
  process.exit(1);
}

function toSqliteUrl(filePath) {
  const normalized = path.resolve(filePath).replace(/\\/g, "/");
  return `file:${normalized}`;
}

if (isProduction && !persistentDiskPath) {
  fail(
    "PERSISTENT_DISK_PATH is required in production. Attach the Render persistent disk and set this variable to the mount path. Temporary storage is not allowed in production.",
  );
}

if (persistentDiskPath) {
  if (!fs.existsSync(persistentDiskPath)) {
    fail(
      `PERSISTENT_DISK_PATH does not exist: ${persistentDiskPath}. Check the Render disk mount path.`,
    );
  }

  const stats = fs.statSync(persistentDiskPath);
  if (!stats.isDirectory()) {
    fail(`PERSISTENT_DISK_PATH is not a directory: ${persistentDiskPath}`);
  }

  try {
    fs.accessSync(persistentDiskPath, fs.constants.W_OK);
  } catch {
    fail(`PERSISTENT_DISK_PATH is not writable: ${persistentDiskPath}`);
  }

  const databaseFile = path.join(
    persistentDiskPath,
    "reduncle-tax-zones.sqlite",
  );
  process.env.DATABASE_URL = toSqliteUrl(databaseFile);
  console.log(
    `[storage] Using persistent SQLite database at ${databaseFile}`,
  );
} else {
  const databaseFile = path.join(process.cwd(), "prisma", "dev.sqlite");
  process.env.DATABASE_URL = toSqliteUrl(databaseFile);
  console.warn(
    "[storage] Development mode: using temporary SQLite storage. This is not allowed in production.",
  );
}

if (isProduction && !process.env.TOKEN_ENCRYPTION_KEY?.trim()) {
  fail(
    "TOKEN_ENCRYPTION_KEY is required in production. Configure it in Render. Do not store this key next to the database.",
  );
}

if (
  process.env.TOKEN_ENCRYPTION_KEY &&
  !/^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY.trim())
) {
  fail(
    "TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes) for AES-256-GCM.",
  );
}
