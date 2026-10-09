import "server-only";
import { db } from "@/lib/db";
import { deleteBlobs } from "@/lib/uploads/blob";
import { releaseStorage } from "@/lib/uploads/storage";
import { HIDDEN_TASKS } from "./types";

export const MAX_OUTPUT_TITLE_LENGTH = 120;

/** Outputs still being written hold coins (or are being corrected), so they cannot be deleted yet. */
const BUSY_STATUSES = ["pending", "streaming", "validating"];

export type ManageResult = { ok: true } | { ok: false; reason: "not-found" | "invalid" | "busy" | "failed" };

/** A user-given name: whitespace collapsed; empty means "back to the default title". */
export function normaliseOutputTitle(value: unknown): string | null | undefined {
  if (typeof value !== "string") return undefined;
  const title = value.replace(/\s+/g, " ").trim();
  if (title.length > MAX_OUTPUT_TITLE_LENGTH) return undefined;
  return title || null;
}

/** Renames one visible output of the user (an empty name restores the default title). */
export async function renameOutput(userId: string, outputId: string, value: unknown): Promise<ManageResult> {
  const title = normaliseOutputTitle(value);
  if (title === undefined) return { ok: false, reason: "invalid" };
  const updated = await db.generation.updateMany({ where: { id: outputId, userId, task: { notIn: HIDDEN_TASKS } }, data: { title } });
  return updated.count ? { ok: true } : { ok: false, reason: "not-found" };
}

/**
 * Deletes one visible output with its rewrites, versions, citations, corrections and exports. Stored export
 * files go first; if they cannot be removed, nothing is deleted, so no stored object is orphaned. The storage
 * the exports counted is released in the same transaction as the delete.
 */
export async function deleteOutput(userId: string, outputId: string): Promise<ManageResult> {
  const output = await db.generation.findFirst({
    where: { id: outputId, userId, task: { notIn: HIDDEN_TASKS } },
    select: { id: true, status: true },
  });
  if (!output) return { ok: false, reason: "not-found" };
  if (BUSY_STATUSES.includes(output.status)) return { ok: false, reason: "busy" };
  const running = await db.correctionRound.count({ where: { userId, generationId: output.id, status: "running" } });
  if (running) return { ok: false, reason: "busy" };

  const stored = await db.export.findMany({ where: { userId, generationId: output.id, NOT: { blobPath: null } }, select: { blobPath: true } });
  if (stored.length && !(await deleteBlobs(stored.map((e) => e.blobPath), { generationId: output.id }))) return { ok: false, reason: "failed" };

  const removed = await db.$transaction(async (tx) => {
    const counted = await tx.export.findMany({ where: { userId, generationId: output.id, status: "ready", NOT: { blobPath: null } }, select: { bytes: true } });
    const result = await tx.generation.deleteMany({ where: { id: output.id, userId, status: { notIn: BUSY_STATUSES } } });
    const bytes = counted.reduce((sum, e) => sum + e.bytes, 0);
    if (result.count && bytes) await releaseStorage(tx, userId, bytes);
    return result.count;
  });
  return removed ? { ok: true } : { ok: false, reason: "busy" };
}
