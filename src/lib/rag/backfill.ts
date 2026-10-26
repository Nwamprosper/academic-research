import type { PrismaClient } from "@/generated/prisma/client";
import { chunkTextHash, collapseDuplicatePapers, missingFields, normalizeTitle, recordOfPaper } from "./source-record";

export type BackfillCounts = {
  records: number;
  /** Papers that are the same work as another (collapsed when used; rows are never deleted). */
  merged: number;
  possibleDuplicates: number;
  incomplete: number;
  chunksHashed: number;
  chunksDropped: number;
};

const PAGE = 500;

/**
 * Brings existing libraries up to the source-record model: fills each paper's record fields, flags possible
 * duplicates, and hashes chunks (dropping repeats within a document). Idempotent: a second run changes nothing.
 * With `dryRun` it only counts. Original files are never touched.
 */
export async function backfillSources(db: PrismaClient, { dryRun }: { dryRun: boolean }): Promise<BackfillCounts> {
  const counts: BackfillCounts = { records: 0, merged: 0, possibleDuplicates: 0, incomplete: 0, chunksHashed: 0, chunksDropped: 0 };

  // Papers: record fields, then duplicates inside buckets that share the start of their normalised title.
  const buckets = new Map<string, Awaited<ReturnType<typeof db.paper.findMany>>>();
  let cursor: string | undefined;
  for (;;) {
    const rows = await db.paper.findMany({ take: PAGE, orderBy: { id: "asc" }, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
    if (!rows.length) break;
    cursor = rows[rows.length - 1].id;
    for (const row of rows) {
      counts.records++;
      const record = recordOfPaper(row);
      const norm = normalizeTitle(row.title) || null;
      const missing = missingFields(record);
      if (missing.length) counts.incomplete++;
      const changed =
        row.normTitle !== norm ||
        row.corporateAuthor !== record.corporateAuthor ||
        row.missingFields.length !== missing.length ||
        row.missingFields.some((f, i) => f !== missing[i]);
      if (changed && !dryRun) await db.paper.update({ where: { id: row.id }, data: { normTitle: norm, corporateAuthor: record.corporateAuthor, missingFields: missing } });
      if (norm) {
        const key = norm.slice(0, 12);
        buckets.set(key, [...(buckets.get(key) ?? []), row]);
      }
    }
  }
  for (const rows of buckets.values()) {
    if (rows.length < 2) continue;
    const { merged, possible } = collapseDuplicatePapers(rows);
    counts.merged += merged.size;
    counts.possibleDuplicates += possible.length;
    for (const [a, b] of possible) {
      const row = rows.find((r) => r.id === b);
      if (row && row.possibleDuplicateOfId !== a && !dryRun) await db.paper.update({ where: { id: b }, data: { possibleDuplicateOfId: a } });
    }
  }

  // Chunks: hash the ones without a hash and drop a repeat within the same document.
  const seen = new Map<string, Set<string>>();
  let chunkCursor: string | undefined;
  for (;;) {
    const chunks = await db.chunk.findMany({
      take: PAGE,
      orderBy: { id: "asc" },
      select: { id: true, documentId: true, text: true, textHash: true },
      ...(chunkCursor ? { skip: 1, cursor: { id: chunkCursor } } : {}),
    });
    if (!chunks.length) break;
    chunkCursor = chunks[chunks.length - 1].id;
    for (const c of chunks) {
      const hash = c.textHash ?? chunkTextHash(c.text);
      const hashes = seen.get(c.documentId) ?? new Set<string>();
      seen.set(c.documentId, hashes);
      if (hashes.has(hash)) {
        counts.chunksDropped++;
        if (!dryRun) await db.chunk.delete({ where: { id: c.id } });
        continue;
      }
      hashes.add(hash);
      if (c.textHash !== hash) {
        counts.chunksHashed++;
        if (!dryRun) await db.chunk.update({ where: { id: c.id }, data: { textHash: hash } });
      }
    }
  }
  return counts;
}
