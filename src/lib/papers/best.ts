/**
 * "Choose best papers": ranks a project's search results and splits a shortlist into Core papers (used in
 * the writing) and Reserve papers (kept for corrections and extra references). Pure and client-safe; the
 * service gathers candidates and stores the result. The ranking is a recommendation, never a verdict.
 */
import { normaliseWorkType, type WorkType } from "@/lib/work-types";

export const SHORTLIST_FOCUSES = ["balanced", "recent", "local", "full-text"] as const;
export type ShortlistFocus = (typeof SHORTLIST_FOCUSES)[number];

export function isShortlistFocus(value: unknown): value is ShortlistFocus {
  return typeof value === "string" && (SHORTLIST_FOCUSES as readonly string[]).includes(value);
}

export type PaperTier = "core" | "reserve";

/** "full-text": a readable PDF is known; "open": open access without a PDF found; "abstract": abstract only. */
export type AccessLevel = "full-text" | "open" | "abstract";

export type Candidate = {
  id: string;
  /** Best position in any of the project's searches (1 = most relevant). */
  rank: number;
  /** How many of the project's searches returned the paper. */
  searches: number;
  year: number | null;
  citedByCount: number | null;
  access: AccessLevel;
  /** Authors at a Nigerian institution. */
  nigerian: boolean;
  /** Authors at an African institution (Nigeria included). */
  african: boolean;
};

export type Criterion = "relevant" | "recent" | "cited" | "full-text" | "abstract-only" | "nigerian" | "african" | "international";

export type ShortlistItem = {
  paperId: string;
  tier: PaperTier;
  score: number;
  reason: string;
  criteria: Criterion[];
};

/** Core and Reserve sizes per writing type. Core never exceeds the 20 papers a single output can use. */
const SIZES: Partial<Record<WorkType, { core: number; reserve: number }>> = {
  "phd-thesis": { core: 20, reserve: 15 },
  "masters-dissertation": { core: 20, reserve: 12 },
  "undergraduate-project": { core: 20, reserve: 10 },
  "nd-project": { core: 20, reserve: 10 },
  "literature-review": { core: 20, reserve: 8 },
  "journal-article": { core: 15, reserve: 6 },
  "research-proposal": { core: 12, reserve: 5 },
  "grant-proposal": { core: 12, reserve: 5 },
  "seminar-paper": { core: 12, reserve: 5 },
  "conference-paper": { core: 12, reserve: 5 },
  "term-paper": { core: 10, reserve: 5 },
  "technical-report": { core: 8, reserve: 4 },
  "case-study": { core: 8, reserve: 4 },
  "capstone-project": { core: 10, reserve: 5 },
  "institution-document": { core: 8, reserve: 4 },
  "it-report": { core: 8, reserve: 4 },
  presentation: { core: 6, reserve: 3 },
};
const DEFAULT_SIZE = { core: 15, reserve: 5 };

export function shortlistSize(workType: string | null | undefined) {
  return SIZES[normaliseWorkType(workType)] ?? DEFAULT_SIZE;
}

type Weights = { relevance: number; recency: number; citations: number; access: number; local: number };

const WEIGHTS: Record<ShortlistFocus, Weights> = {
  balanced: { relevance: 0.4, recency: 0.2, citations: 0.2, access: 0.2, local: 0 },
  recent: { relevance: 0.3, recency: 0.4, citations: 0.1, access: 0.2, local: 0 },
  local: { relevance: 0.35, recency: 0.15, citations: 0.15, access: 0.15, local: 0.2 },
  "full-text": { relevance: 0.3, recency: 0.15, citations: 0.15, access: 0.4, local: 0 },
};

/** Share of each tier kept for Nigerian and African studies, and for international ones, when available. */
const LOCAL_SHARE: Record<ShortlistFocus, number> = { balanced: 0.3, recent: 0.3, local: 0.5, "full-text": 0.3 };
const INTERNATIONAL_SHARE = 0.3;

const RANK_SPAN = 20;
const RECENT_YEARS = 3;
const OLD_YEARS = 20;
const ACCESS_SCORE: Record<AccessLevel, number> = { "full-text": 1, open: 0.6, abstract: 0.25 };

type Scored = Candidate & { score: number; parts: Omit<Weights, "local"> };

function scoreAll(candidates: Candidate[], focus: ShortlistFocus, thisYear: number): Scored[] {
  const w = WEIGHTS[focus];
  const maxCited = Math.max(10, ...candidates.map((c) => c.citedByCount ?? 0));
  return candidates.map((c) => {
    const relevance = Math.min(1, Math.max(0.05, 1 - (c.rank - 1) / RANK_SPAN) + 0.05 * Math.max(0, c.searches - 1));
    const age = c.year == null ? null : Math.max(0, thisYear - c.year);
    const recency = age == null ? 0.2 : age <= RECENT_YEARS ? 1 : Math.max(0, 1 - (age - RECENT_YEARS) / (OLD_YEARS - RECENT_YEARS));
    const citations = Math.log1p(c.citedByCount ?? 0) / Math.log1p(maxCited);
    const access = ACCESS_SCORE[c.access];
    const local = c.nigerian ? 1 : c.african ? 0.8 : 0;
    const score = w.relevance * relevance + w.recency * recency + w.citations * citations + w.access * access + w.local * local;
    return { ...c, score: Math.round(score * 1000) / 1000, parts: { relevance, recency, citations, access } };
  });
}

function criteriaOf(c: Scored): Criterion[] {
  const out: Criterion[] = [];
  if (c.parts.relevance >= 0.7) out.push("relevant");
  if (c.parts.recency >= 0.75) out.push("recent");
  if (c.parts.citations >= 0.5) out.push("cited");
  out.push(c.access === "abstract" ? "abstract-only" : "full-text");
  out.push(c.nigerian ? "nigerian" : c.african ? "african" : "international");
  return out;
}

/** One plain sentence from the paper's stored facts only; nothing about its content is claimed. */
export function reasonFor(c: Pick<Scored, "parts" | "year" | "citedByCount" | "access" | "nigerian" | "african">): string {
  const parts: string[] = [];
  parts.push(c.parts.relevance >= 0.7 ? "Closely matches your search" : "Relevant to your search");
  if (c.year != null) parts.push(c.parts.recency >= 0.75 ? `recent (${c.year})` : `published ${c.year}`);
  if (c.citedByCount) parts.push(`cited ${c.citedByCount} ${c.citedByCount === 1 ? "time" : "times"}`);
  if (c.nigerian) parts.push("Nigerian authors");
  else if (c.african) parts.push("African authors");
  const access = c.access === "full-text" ? "full text available" : c.access === "open" ? "open access" : "abstract only";
  return `${parts.join(", ")}; ${access}.`;
}

/** Highest scores first, keeping at least `localMin` local and `intlMin` international papers when available. */
function pickMixed(pool: Scored[], count: number, localMin: number, intlMin: number): Scored[] {
  if (count <= 0) return [];
  const local = pool.filter((c) => c.african);
  const intl = pool.filter((c) => !c.african);
  const chosen = new Set<Scored>([...local.slice(0, Math.min(localMin, count)), ...intl.slice(0, Math.min(intlMin, count))]);
  for (const c of pool) {
    if (chosen.size >= count) break;
    chosen.add(c);
  }
  return pool.filter((c) => chosen.has(c)).slice(0, count);
}

/**
 * Ranks the candidates and returns Core then Reserve items, each tier ordered by score. Candidates must
 * already exclude retracted papers and papers with no readable text.
 */
export function buildShortlist(
  candidates: Candidate[],
  options: { focus: ShortlistFocus; core: number; reserve: number; thisYear?: number },
): ShortlistItem[] {
  const thisYear = options.thisYear ?? new Date().getFullYear();
  const pool = scoreAll(candidates, options.focus, thisYear).sort((a, b) => b.score - a.score || a.rank - b.rank);
  const share = LOCAL_SHARE[options.focus];
  const core = pickMixed(pool, options.core, Math.ceil(options.core * share), Math.ceil(options.core * INTERNATIONAL_SHARE));
  const rest = pool.filter((c) => !core.includes(c));
  const reserve = pickMixed(rest, options.reserve, Math.ceil(options.reserve * share), Math.ceil(options.reserve * INTERNATIONAL_SHARE));
  const toItem = (tier: PaperTier) => (c: Scored): ShortlistItem => ({ paperId: c.id, tier, score: c.score, reason: reasonFor(c), criteria: criteriaOf(c) });
  return [...core.map(toItem("core")), ...reserve.map(toItem("reserve"))];
}
