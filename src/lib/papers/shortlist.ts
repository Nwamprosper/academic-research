import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isAfricanCountry } from "@/lib/academic/countries";
import { fetchPaperFacts } from "@/lib/academic/openalex";
import type { PaperAuthor } from "@/lib/academic/types";
import { BEST_PAPERS_COPY as C } from "@/lib/copy/best-papers";
import { db } from "@/lib/db";
import { MAX_PAPERS } from "@/lib/generation/types";
import { buildShortlist, shortlistSize, type AccessLevel, type Candidate, type PaperTier, type ShortlistFocus, type ShortlistItem } from "./best";

/** Candidates considered per run: the most relevant hits across the project's searches. */
const POOL_SIZE = 150;
/** An abstract shorter than this is too thin to write from. */
const MIN_ABSTRACT = 100;

export type ShortlistRow = ShortlistItem & {
  title: string;
  authors: string;
  year: number | null;
  venue: string | null;
  inList: boolean;
};

export type ShortlistProposal = {
  shortlistId: string;
  focus: ShortlistFocus;
  items: ShortlistRow[];
  /** Papers already picked that are not in the search results; they stay as Core papers. */
  keptOutside: number;
  /** Every current Core pick, so the dialog can keep the Core total within the limit. */
  existingCore: string[];
  /** The Core and Reserve sizes for the project's writing type, before any shortfall. */
  size: { core: number; reserve: number };
};

export class ShortlistError extends Error {}

function authorsLabel(authors: unknown): string {
  const names = Array.isArray(authors) ? (authors as PaperAuthor[]).map((a) => a.name).filter(Boolean) : [];
  if (names.length === 0) return "Authors not listed";
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} et al.` : names.join(", ");
}

function accessOf(paper: { oaPdfUrl: string | null; isOpenAccess: boolean; document: { source: string; status: string } | null }): AccessLevel | null {
  const doc = paper.document;
  if (doc && (doc.status === "no_text" || doc.status === "failed")) return null;
  if (doc?.status === "ready" && doc.source === "pdf") return "full-text";
  if (paper.oaPdfUrl && doc?.status !== "abstract_only") return "full-text";
  return paper.isOpenAccess ? "open" : "abstract";
}

/** Re-checks retraction and author countries with OpenAlex; on failure the stored values are used. */
async function refreshFacts(papers: { id: string; openalexId: string | null; isRetracted: boolean; authorCountries: string[] }[]) {
  const byOpenAlex = new Map(papers.filter((p) => p.openalexId).map((p) => [p.openalexId!, p]));
  if (!byOpenAlex.size) return;
  let facts;
  try {
    facts = await fetchPaperFacts([...byOpenAlex.keys()]);
  } catch (error) {
    console.warn(JSON.stringify({ event: "best_papers.facts_failed", error: error instanceof Error ? error.message : "unknown" }));
    return;
  }
  await Promise.all(
    facts.map((f) => {
      const paper = byOpenAlex.get(f.openalexId);
      if (!paper) return null;
      const same = paper.isRetracted === f.isRetracted && paper.authorCountries.join() === f.authorCountries.join();
      paper.isRetracted = f.isRetracted;
      paper.authorCountries = f.authorCountries;
      return same ? null : db.paper.update({ where: { id: paper.id }, data: { isRetracted: f.isRetracted, authorCountries: f.authorCountries } });
    }),
  );
}

/** Ranks the project's search results and stores the shortlist as "proposed". Nothing is picked yet. */
export async function proposeShortlist(userId: string, projectId: string, focus: ShortlistFocus): Promise<ShortlistProposal> {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    select: { projectType: true, savedPapers: { select: { paperId: true, tier: true } } },
  });
  if (!project) throw new ShortlistError(C.failed);

  const hits = await db.searchHit.findMany({ where: { search: { projectId, userId } }, select: { paperId: true, rank: true } });
  const seen = new Map<string, { rank: number; searches: number }>();
  for (const hit of hits) {
    const prev = seen.get(hit.paperId);
    seen.set(hit.paperId, prev ? { rank: Math.min(prev.rank, hit.rank), searches: prev.searches + 1 } : { rank: hit.rank, searches: 1 });
  }
  const poolIds = [...seen.entries()].sort((a, b) => a[1].rank - b[1].rank || b[1].searches - a[1].searches).slice(0, POOL_SIZE).map(([id]) => id);

  const papers = poolIds.length
    ? await db.paper.findMany({
        where: { id: { in: poolIds } },
        select: {
          id: true,
          openalexId: true,
          title: true,
          authors: true,
          year: true,
          venue: true,
          abstract: true,
          citedByCount: true,
          isOpenAccess: true,
          oaPdfUrl: true,
          isRetracted: true,
          authorCountries: true,
          document: { select: { source: true, status: true } },
        },
      })
    : [];
  await refreshFacts(papers);

  const candidates: Candidate[] = [];
  for (const p of papers) {
    if (p.isRetracted) continue;
    const access = accessOf(p);
    if (!access) continue;
    if (access !== "full-text" && (p.abstract?.trim().length ?? 0) < MIN_ABSTRACT) continue;
    const hit = seen.get(p.id)!;
    candidates.push({
      id: p.id,
      rank: hit.rank,
      searches: hit.searches,
      year: p.year,
      citedByCount: p.citedByCount,
      access,
      nigerian: p.authorCountries.includes("NG"),
      african: p.authorCountries.some(isAfricanCountry),
    });
  }

  const size = shortlistSize(project.projectType);
  const poolSet = new Set(poolIds);
  const keptOutside = project.savedPapers.filter((s) => s.tier === "core" && !poolSet.has(s.paperId)).length;
  const items = buildShortlist(candidates, { focus, core: Math.max(0, Math.min(size.core, MAX_PAPERS - keptOutside)), reserve: size.reserve });

  const shortlist = await db.paperShortlist.create({
    data: { userId, projectId, focus, items: items as unknown as Prisma.InputJsonValue },
    select: { id: true },
  });

  const byId = new Map(papers.map((p) => [p.id, p]));
  const picked = new Set(project.savedPapers.map((s) => s.paperId));
  const rows: ShortlistRow[] = items.map((item) => {
    const p = byId.get(item.paperId)!;
    return { ...item, title: p.title, authors: authorsLabel(p.authors), year: p.year, venue: p.venue, inList: picked.has(p.id) };
  });
  const existingCore = project.savedPapers.filter((s) => s.tier === "core").map((s) => s.paperId);
  return { shortlistId: shortlist.id, focus, items: rows, keptOutside, existingCore, size };
}

/**
 * Saves the approved papers with their tier and reason and logs the decision. Only papers offered in this
 * shortlist are accepted; papers already picked keep their notes and change tier only if approved here.
 */
export async function approveShortlist(userId: string, shortlistId: string, core: string[], reserve: string[]) {
  const shortlist = await db.paperShortlist.findFirst({ where: { id: shortlistId, userId }, select: { id: true, projectId: true, status: true, items: true } });
  if (!shortlist) throw new ShortlistError(C.approveFailed);
  if (shortlist.status !== "proposed") throw new ShortlistError(C.changed);

  const offered = new Map((shortlist.items as unknown as ShortlistItem[]).map((i) => [i.paperId, i]));
  const coreIds = [...new Set(core)].filter((id) => offered.has(id));
  const reserveIds = [...new Set(reserve)].filter((id) => offered.has(id) && !coreIds.includes(id));
  if (coreIds.length + reserveIds.length === 0) throw new ShortlistError(C.noneLeft);

  const approvedIds = new Set([...coreIds, ...reserveIds]);
  const otherCore = await db.savedPaper.count({ where: { projectId: shortlist.projectId, tier: "core", paperId: { notIn: [...approvedIds] } } });
  if (otherCore + coreIds.length > MAX_PAPERS) throw new ShortlistError(C.tooManyCore(MAX_PAPERS));

  const save = (paperId: string, tier: PaperTier) => {
    const reason = offered.get(paperId)!.reason;
    return db.savedPaper.upsert({
      where: { projectId_paperId: { projectId: shortlist.projectId, paperId } },
      create: { projectId: shortlist.projectId, paperId, tier, reason },
      update: { tier, reason },
    });
  };
  await db.$transaction([
    ...coreIds.map((id) => save(id, "core")),
    ...reserveIds.map((id) => save(id, "reserve")),
    db.paperShortlist.update({
      where: { id: shortlist.id },
      data: { status: "approved", approved: { core: coreIds, reserve: reserveIds }, decidedAt: new Date() },
    }),
  ]);
  return { projectId: shortlist.projectId, core: coreIds.length, reserve: reserveIds.length };
}

/** Logs a cancelled shortlist; nothing else changes. */
export async function cancelShortlist(userId: string, shortlistId: string) {
  await db.paperShortlist.updateMany({ where: { id: shortlistId, userId, status: "proposed" }, data: { status: "cancelled", decidedAt: new Date() } });
}

/** Moves one picked paper between Core and Reserve. */
export async function setPaperTier(userId: string, projectId: string, paperId: string, tier: PaperTier) {
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { id: true } });
  if (!project) throw new ShortlistError(C.approveFailed);
  if (tier === "core") {
    const core = await db.savedPaper.count({ where: { projectId, tier: "core" } });
    if (core >= MAX_PAPERS) throw new ShortlistError(C.tooManyCore(MAX_PAPERS));
  }
  await db.savedPaper.updateMany({ where: { projectId, paperId }, data: { tier } });
}
