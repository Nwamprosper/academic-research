import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";

/** A generation still pending or being written after this long was interrupted (for example by a restart). */
export const STALE_MS = 15 * 60 * 1000;

const UNFINISHED = ["pending", "streaming", "validating"];

export function isStaleGeneration(row: { status: string; updatedAt: Date }, now = Date.now()): boolean {
  return UNFINISHED.includes(row.status) && now - row.updatedAt.getTime() > STALE_MS;
}

/** Where-clause for unfinished generations last updated before `now - STALE_MS`. */
export function staleGenerationsWhere(now: Date): Prisma.GenerationWhereInput {
  return { status: { in: UNFINISHED }, updatedAt: { lt: new Date(now.getTime() - STALE_MS) } };
}

/**
 * Marks interrupted generations as failed with a neutral message, which also releases the coins they held.
 * Called when outputs are read (optionally scoped) and by the daily clean-up job.
 */
export async function expireStaleGenerations(now = new Date(), scope: Prisma.GenerationWhereInput = {}): Promise<{ expired: number }> {
  const { count } = await db.generation.updateMany({
    where: { ...scope, ...staleGenerationsWhere(now) },
    data: { status: "failed", error: OUTPUT_COPY.stale },
  });
  return { expired: count };
}
