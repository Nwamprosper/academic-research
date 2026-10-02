import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * node-postgres ignores libpq's `channel_binding` and warns on `sslmode=require` (which it already
 * treats as `verify-full`). Map both to its explicit options so Neon URLs work unchanged.
 */
function pgConfig(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const enableChannelBinding = url.searchParams.get("channel_binding") === "require";
  url.searchParams.delete("channel_binding");
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");
  return { connectionString: url.toString(), enableChannelBinding };
}

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg(pgConfig(connectionString)) });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
