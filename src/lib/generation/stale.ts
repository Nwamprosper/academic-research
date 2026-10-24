import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";

/** Automatic resumes of a paused job stop after this many starts; a manual resume starts the count again. */
export const MAX_AUTO_ATTEMPTS = 3;

/** A generation with no sign of life (heartbeat, or last update) for this long was interrupted, for example by a restart. Longer than the 300 s route limit. */
export const STALE_MS = 6 * 60 * 1000;

const UNFINISHED = ["pending", "streaming", "validating"];

export function isStaleGeneration(row: { status: string; updatedAt: Date; lastHeartbeat?: Date | null }, now = Date.now()): boolean {
  const alive = (row.lastHeartbeat ?? row.updatedAt).getTime();
  return UNFINISHED.includes(row.status) && now - alive > STALE_MS;
}

/** Where-clause for unfinished generations whose last sign of life was before `now - STALE_MS`. */
export function staleGenerationsWhere(now: Date): Prisma.GenerationWhereInput {
  const before = new Date(now.getTime() - STALE_MS);
  return {
    status: { in: UNFINISHED },
    OR: [{ lastHeartbeat: { lt: before } }, { lastHeartbeat: null, updatedAt: { lt: before } }],
  };
}

/**
 * Pauses interrupted generations instead of failing them: their finished sections are kept and the job can be
 * resumed (by the user, or automatically by the watch). A paused job holds no coins and is not charged.
 * Called when outputs are read (optionally scoped) and by the clean-up job.
 */
export async function expireStaleGenerations(now = new Date(), scope: Prisma.GenerationWhereInput = {}): Promise<{ expired: number; failed: number }> {
  // A job already started the automatic limit of times keeps being interrupted: it ends as failed, with a message and Retry.
  const failed = await db.generation.updateMany({
    where: { ...scope, ...staleGenerationsWhere(now), attempts: { gte: MAX_AUTO_ATTEMPTS } },
    data: { status: "failed", error: OUTPUT_COPY.tookTooLong },
  });
  const { count } = await db.generation.updateMany({
    where: { ...scope, ...staleGenerationsWhere(now) },
    data: { status: "paused", error: OUTPUT_COPY.interrupted },
  });
  return { expired: count, failed: failed.count };
}
