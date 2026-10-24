import "server-only";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";

/**
 * Time limits and the final failed state of a written output. A step must end before the route's 300 s limit,
 * so a step that runs long ends as "failed" with a message the student can see (and Retry), instead of being cut
 * off and left looking busy.
 */

/** Longest one step of a job may run: under the advance route's `maxDuration` of 300 s. */
export const STEP_LIMIT_MS = 280_000;

export class StepTimeoutError extends Error {
  constructor() {
    super("The step timed out");
    this.name = "StepTimeoutError";
  }
}

/** Resolves with `work`, or rejects with `StepTimeoutError` once `ms` has passed (the work is not cancelled). */
export async function withStepLimit<T>(work: Promise<T>, ms = STEP_LIMIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeoutError()), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** Retries a write that must not be lost; logs when it still fails. Returns whether it was saved. */
export async function persistState(label: string, write: () => Promise<unknown>, attempts = 3): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      await write();
      return true;
    } catch (error) {
      if (i === attempts - 1) console.error(JSON.stringify({ event: `generation.${label}_not_saved`, error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  return false;
}

/**
 * Ends a job that is still unfinished as "failed" with `message`, keeping its saved sections. Only an unfinished
 * job is touched, so a job that finished in the meantime is never overwritten. Retried; returns whether it was saved.
 */
export async function markGenerationFailed(generationId: string, message: string, extra: { latencyMs?: number; costEstimateUsd?: string } = {}): Promise<boolean> {
  return persistState("failed_state", () =>
    db.generation.updateMany({
      where: { id: generationId, status: { in: ["pending", "streaming", "validating", "paused"] } },
      data: { status: "failed", error: message, ...extra },
    }),
  );
}

export const STEP_TIMEOUT_MESSAGE = OUTPUT_COPY.tookTooLong;
