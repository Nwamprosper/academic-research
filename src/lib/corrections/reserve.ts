import "server-only";
import type { CitationReport } from "@/lib/ai/citations";
import { db } from "@/lib/db";
import { buildReferences } from "@/lib/generation/render";
import { ensureIngested, type UsageRecord } from "@/lib/generation/store";
import type { SourceOrder, StoredReference } from "@/lib/generation/types";

/** Reserve papers a correction may draw on. */
export const MAX_RESERVE_SOURCES = 6;

/**
 * The project's Reserve papers not already among the document's sources, ingested so they can be searched.
 * Core papers are never added: the document keeps exactly the Core papers it was written from.
 */
export async function reservePapers(projectId: string, existing: string[], usage: UsageRecord[]) {
  const rows = await db.savedPaper.findMany({
    where: { projectId, tier: "reserve", paperId: { notIn: existing }, paper: { isRetracted: false } },
    orderBy: { createdAt: "asc" },
    take: MAX_RESERVE_SOURCES,
    select: { paper: true },
  });
  const papers = rows.map((r) => r.paper);
  if (papers.length) await ensureIngested(papers, { usage }).catch((error) => console.warn("Reserve ingestion failed:", error));
  return papers;
}

/** Reserve papers come after the document's sources, so its existing P-numbers never shift. */
export function withReserve(base: SourceOrder, reserveIds: string[]): SourceOrder {
  return reserveIds.length ? { ...base, paperIds: [...base.paperIds, ...reserveIds] } : base;
}

/** Reference entries for the Reserve papers the rewritten section validly cites (none if it cites none). */
export function citedReserve(
  report: Pick<CitationReport, "rows">,
  reserveIds: string[],
  order: SourceOrder,
  papers: Parameters<typeof buildReferences>[0],
): { sourceOrder: SourceOrder; entries: StoredReference[] } | undefined {
  const cited = new Set(report.rows.filter((r) => r.valid && r.paperId && reserveIds.includes(r.paperId)).map((r) => r.paperId!));
  if (!cited.size) return undefined;
  return { sourceOrder: order, entries: buildReferences(papers, cited).filter((e) => cited.has(e.paperId)) };
}

/** Stored entries plus newly cited ones, papers sorted by reference text and uploaded files last. */
export function withAddedEntries(entries: StoredReference[], added: StoredReference[]): StoredReference[] {
  const known = new Set(entries.map((e) => e.paperId));
  const fresh = added.filter((e) => !known.has(e.paperId));
  if (!fresh.length) return entries;
  const all = [...entries, ...fresh];
  const papers = all.filter((e) => e.basis !== "upload").sort((a, b) => a.text.localeCompare(b.text, "en-GB"));
  return [...papers, ...all.filter((e) => e.basis === "upload")];
}
