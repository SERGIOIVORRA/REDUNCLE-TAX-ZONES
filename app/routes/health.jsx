import prisma from "../db.server";
import { getPersistentDiskPath } from "../storage.server";

export const loader = async () => {
  const isProduction = process.env.NODE_ENV === "production";
  const persistentDiskPath = getPersistentDiskPath();

  try {
    await prisma.$queryRaw`SELECT 1`;

    return Response.json({
      ok: true,
      service: "reduncle-tax-zones",
      storage: persistentDiskPath ? "persistent" : isProduction ? "missing" : "development",
    });
  } catch (error) {
    console.error("[health] Database check failed", {
      message: error instanceof Error ? error.message : "unknown",
    });

    return Response.json(
      {
        ok: false,
        service: "reduncle-tax-zones",
      },
      { status: 503 },
    );
  }
};
