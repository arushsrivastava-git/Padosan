import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var padosanPrisma: PrismaClient | undefined;
}

/**
 * Shared Prisma client for the API process.
 *
 * A singleton avoids creating a new connection pool per controller import. The
 * global cache is especially useful in development where file watchers reload
 * modules often, but it is harmless in a normal production Node.js process.
 */
export const prisma =
  globalThis.padosanPrisma ??
  new PrismaClient({
    adapter: new PrismaPg(readDatabaseUrl()),
    log: process.env.NODE_ENV === "development" ? ["query", "warn", "error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.padosanPrisma = prisma;
}

function readDatabaseUrl() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set before PrismaClient is created.");
  }

  return databaseUrl;
}
