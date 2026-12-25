import { PrismaClient } from "@prisma/client";
import { assertStorageReady } from "./storage.server.js";

assertStorageReady();

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const prisma = global.prismaGlobal ?? new PrismaClient();

if (process.env.NODE_ENV !== "test" && process.env.TOKEN_REFRESH_SCHEDULER !== "off") {
  queueMicrotask(() => {
    import("./shopify.server.js").catch((error) => {
      console.error("[token-refresh] Failed to start scheduler", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    });
  });
}

export default prisma;
