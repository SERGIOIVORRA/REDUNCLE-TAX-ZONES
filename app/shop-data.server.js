import prisma from "./db.server.js";

export async function deleteShopSessions(shop) {
  if (!shop) {
    return { count: 0 };
  }

  return prisma.session.deleteMany({ where: { shop } });
}
