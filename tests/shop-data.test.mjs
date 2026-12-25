import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  cleanupTempDatabase,
  createTempDatabase,
  importAppModule,
} from "./helpers.mjs";

const tempDb = createTempDatabase();
const { deleteShopSessions } = await importAppModule("./app/shop-data.server.js");
const { default: appPrisma } = await importAppModule("./app/db.server.js");
const prisma = new PrismaClient();

test.after(async () => {
  await prisma.$disconnect();
  await appPrisma.$disconnect();
  cleanupTempDatabase(tempDb.directory);
});

test("deletes all tokens for an uninstalled shop", async () => {
  await prisma.session.create({
    data: {
      id: "offline_gone.myshopify.com",
      shop: "gone.myshopify.com",
      state: "state",
      isOnline: false,
      accessToken: "token-a",
      refreshToken: "refresh-a",
    },
  });
  await prisma.session.create({
    data: {
      id: "offline_keep.myshopify.com",
      shop: "keep.myshopify.com",
      state: "state",
      isOnline: false,
      accessToken: "token-b",
      refreshToken: "refresh-b",
    },
  });

  const result = await deleteShopSessions("gone.myshopify.com");
  assert.equal(result.count, 1);

  const deleted = await prisma.session.findUnique({
    where: { id: "offline_gone.myshopify.com" },
  });
  const kept = await prisma.session.findUnique({
    where: { id: "offline_keep.myshopify.com" },
  });

  assert.equal(deleted, null);
  assert.equal(kept.shop, "keep.myshopify.com");
});
