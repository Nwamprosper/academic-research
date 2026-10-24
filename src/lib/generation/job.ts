import "server-only";
import { db } from "@/lib/db";
import { OUTPUT_COPY } from "@/lib/copy";
import { scheduleGeneration } from "./pipeline";
import { MAX_AUTO_ATTEMPTS } from "./stale";
import { HIDDEN_TASKS } from "./types";

export { MAX_AUTO_ATTEMPTS };

const CANCELLABLE = ["pending", "streaming", "validating", "paused"];
const RESUMABLE = ["paused", "cancelled", "failed"];

export type JobResult = { ok: true } | { ok: false; reason: "not-found" | "not-allowed" };

/**
 * Stops a job. Its finished sections are kept, nothing more is scheduled, and the running step ends after
 * the section it is writing. Nothing is charged: a charge happens only when an output completes.
 */
export async function cancelGeneration(userId: string, generationId: string): Promise<JobResult> {
  const { count } = await db.generation.updateMany({
    where: { id: generationId, userId, task: { notIn: HIDDEN_TASKS }, status: { in: CANCELLABLE } },
    data: { status: "cancelled", error: null },
  });
  if (count === 1) return { ok: true };
  const exists = await db.generation.findFirst({ where: { id: generationId, userId }, select: { id: true } });
  return { ok: false, reason: exists ? "not-allowed" : "not-found" };
}

/**
 * Continues a paused, cancelled or failed job from its first section that is not done.
 * Billing: the job keeps the coin cost frozen when it was created and is charged once, when it completes
 * (`chargeAction` is idempotent per generation). Resuming therefore never reserves coins again.
 */
export async function resumeGeneration(userId: string, generationId: string, options: { automatic?: boolean } = {}): Promise<JobResult> {
  const { count } = await db.generation.updateMany({
    where: {
      id: generationId,
      userId,
      task: { notIn: HIDDEN_TASKS },
      status: { in: RESUMABLE },
      ...(options.automatic ? { attempts: { lt: MAX_AUTO_ATTEMPTS } } : {}),
    },
    data: { status: "pending", error: null, lastHeartbeat: new Date(), ...(options.automatic ? {} : { attempts: 0 }) },
  });
  if (count !== 1) {
    const exists = await db.generation.findFirst({ where: { id: generationId, userId }, select: { id: true } });
    return { ok: false, reason: exists ? "not-allowed" : "not-found" };
  }
  await scheduleGeneration(generationId, userId);
  return { ok: true };
}

/** Jobs an interruption paused (they had started; a cancelled job is left alone) are resumed if paused at most this long ago. */
const AUTO_RESUME_WINDOW_MS = 6 * 60 * 60 * 1000;

/** Run by the 10-minute watch: picks up jobs a restart or timeout left paused. */
export async function resumeStalledGenerations(now = new Date()): Promise<{ resumed: number; failed: number }> {
  // Paused jobs that used up their automatic resumes end as failed, so they show a message and Retry rather than waiting.
  const exhausted = await db.generation.updateMany({
    where: { status: "paused", attempts: { gte: MAX_AUTO_ATTEMPTS }, task: { notIn: HIDDEN_TASKS } },
    data: { status: "failed", error: OUTPUT_COPY.tookTooLong },
  });
  const paused = await db.generation.findMany({
    where: { status: "paused", attempts: { gte: 1, lt: MAX_AUTO_ATTEMPTS }, task: { notIn: HIDDEN_TASKS }, updatedAt: { gt: new Date(now.getTime() - AUTO_RESUME_WINDOW_MS) } },
    select: { id: true, userId: true },
    take: 20,
  });
  let resumed = 0;
  for (const job of paused) {
    const result = await resumeGeneration(job.userId, job.id, { automatic: true }).catch((error) => {
      console.error(JSON.stringify({ event: "generation.auto_resume_failed", generationId: job.id, error: error instanceof Error ? error.name : "UnknownError" }));
      return null;
    });
    if (result?.ok) resumed++;
  }
  return { resumed, failed: exhausted.count };
}
