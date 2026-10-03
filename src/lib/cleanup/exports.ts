import "server-only";
import { db } from "@/lib/db";
import { deleteBlobs } from "@/lib/uploads/blob";
import { releaseStorage } from "@/lib/uploads/storage";

/** Exports whose 7 days have passed (stored or streamed rows). */
export function expiredExportsWhere(now: Date) {
  return { expiresAt: { lte: now } };
}

type ExpiredRow = { id: string; userId: string; blobPath: string | null; bytes: number; status: string };

/** Bytes per user that a set of rows counted toward storage (only stored exports were counted). */
export function storageByUser(rows: Pick<ExpiredRow, "userId" | "blobPath" | "bytes" | "status">[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row.blobPath || row.status !== "ready") continue;
    totals.set(row.userId, (totals.get(row.userId) ?? 0) + row.bytes);
  }
  return totals;
}

const BATCH = 500;

/**
 * Deletes expired exports: blobs first (best effort). Rows whose blob could not be deleted stay for the
 * next run, so no stored object is ever orphaned; the rest are deleted and their storage released.
 */
export async function deleteExpiredExports(now = new Date()): Promise<{ deleted: number; kept: number; bytesReleased: number }> {
  const rows: ExpiredRow[] = await db.export.findMany({
    where: expiredExportsWhere(now),
    orderBy: { expiresAt: "asc" },
    take: BATCH,
    select: { id: true, userId: true, blobPath: true, bytes: true, status: true },
  });
  if (!rows.length) return { deleted: 0, kept: 0, bytesReleased: 0 };

  const withBlob = rows.filter((r) => r.blobPath);
  const blobsDeleted = withBlob.length === 0 || (await deleteBlobs(withBlob.map((r) => r.blobPath), { job: "cleanup.exports" }));
  const removable = blobsDeleted ? rows : rows.filter((r) => !r.blobPath);
  if (!removable.length) return { deleted: 0, kept: rows.length, bytesReleased: 0 };

  const released = storageByUser(removable);
  const deleted = await db.$transaction(async (tx) => {
    const result = await tx.export.deleteMany({ where: { id: { in: removable.map((r) => r.id) } } });
    for (const [userId, bytes] of released) await releaseStorage(tx, userId, bytes);
    return result.count;
  });
  return { deleted, kept: rows.length - removable.length, bytesReleased: [...released.values()].reduce((a, b) => a + b, 0) };
}
