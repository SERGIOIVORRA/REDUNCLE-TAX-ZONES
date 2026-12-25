import { PrismaClient } from "@prisma/client";
import { assertStorageReady } from "./storage.server";

assertStorageReady();

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const prisma = global.prismaGlobal ?? new PrismaClient();

export default prisma;
