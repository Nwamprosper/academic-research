import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { expireStaleGenerations } from "@/lib/generation/stale";
import { deleteExpiredExports } from "./exports";

/**
 * The daily clean-up job (Vercel Cron → GET /api/cron/cleanup). Each task runs on its own, so one failure
 * never stops the others; 3F adds plan-lapse and file-retention tasks to this list.
 */
export type CleanupTask = { name: string; run: (now: Date) => Promise<Record<string, number>> };

export const CLEANUP_TASKS: CleanupTask[] = [
  { name: "expired-exports", run: deleteExpiredExports },
  { name: "stale-generations", run: (now) => expireStaleGenerations(now) },
  {
    name: "stuck-full-documents",
    run: async (now) => {
      const { resumeStuckDocuments } = await import("@/lib/full-document/runner");
      return resumeStuckDocuments(now);
    },
  },
];

export type CleanupReport = Record<string, { ok: true; result: Record<string, number> } | { ok: false; error: string }>;

export async function runCleanup(now = new Date(), tasks: CleanupTask[] = CLEANUP_TASKS): Promise<CleanupReport> {
  const report: CleanupReport = {};
  for (const task of tasks) {
    try {
      report[task.name] = { ok: true, result: await task.run(now) };
    } catch (error) {
      const name = error instanceof Error ? error.name : "UnknownError";
      console.error(JSON.stringify({ event: "cleanup.task_failed", task: task.name, error: name }));
      report[task.name] = { ok: false, error: name };
    }
  }
  return report;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/** `Authorization: Bearer <CRON_SECRET>`, compared in constant time. No secret configured: always refused. */
export function isAuthorisedCron(header: string | null, secret: string | undefined): boolean {
  const expected = secret?.trim();
  if (!expected || !header) return false;
  return timingSafeEqual(digest(header), digest(`Bearer ${expected}`));
}
