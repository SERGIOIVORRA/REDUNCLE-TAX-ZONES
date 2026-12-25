import fs from "node:fs";
import path from "node:path";

const isProduction = process.env.NODE_ENV === "production";

export function getPersistentDiskPath() {
  return process.env.PERSISTENT_DISK_PATH?.trim() || "";
}

export function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const persistentDiskPath = getPersistentDiskPath();

  if (persistentDiskPath) {
    return `file:${path
      .resolve(persistentDiskPath, "reduncle-tax-zones.sqlite")
      .replace(/\\/g, "/")}`;
  }

  if (isProduction) {
    throw new Error(
      "PERSISTENT_DISK_PATH is required in production. Temporary storage is not allowed.",
    );
  }

  return `file:${path
    .resolve(process.cwd(), "prisma", "dev.sqlite")
    .replace(/\\/g, "/")}`;
}

export function assertStorageReady() {
  const persistentDiskPath = getPersistentDiskPath();

  if (isProduction && !persistentDiskPath) {
    throw new Error(
      "PERSISTENT_DISK_PATH is required in production. Temporary storage is not allowed.",
    );
  }

  if (persistentDiskPath && !fs.existsSync(persistentDiskPath)) {
    throw new Error(
      `PERSISTENT_DISK_PATH does not exist: ${persistentDiskPath}`,
    );
  }

  process.env.DATABASE_URL = resolveDatabaseUrl();
}
