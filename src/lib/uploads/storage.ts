import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Client = Prisma.TransactionClient | typeof db;

/** Adds stored bytes to the user's storage use (exports: counted while stored, without a quota check). */
export async function addStorage(client: Client, userId: string, bytes: number) {
  if (bytes <= 0) return;
  await client.$executeRaw`
    UPDATE "User" SET "storageBytesUsed" = "storageBytesUsed" + ${BigInt(bytes)} WHERE "id" = ${userId}`;
}

/** Releases stored bytes, never going below zero. */
export async function releaseStorage(client: Client, userId: string, bytes: number) {
  if (bytes <= 0) return;
  await client.$executeRaw`
    UPDATE "User" SET "storageBytesUsed" = GREATEST(0, "storageBytesUsed" - ${BigInt(bytes)}) WHERE "id" = ${userId}`;
}
