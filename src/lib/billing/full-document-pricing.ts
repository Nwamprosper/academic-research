/**
 * Full documents: which coin action a work type uses, and how its price is split across segments.
 * Pure and client-safe; the database side is `full-document.ts`.
 */
import { normaliseWorkType, type WorkType } from "@/lib/work-types";
import { ACTION_COST_DEFAULTS, type ActionId } from "./defaults";

export const FULL_DOCUMENT_ACTIONS = ["full-project", "full-proposal", "full-paper", "full-document", "full-dissertation", "full-thesis"] as const satisfies readonly ActionId[];
export type FullDocumentAction = (typeof FULL_DOCUMENT_ACTIONS)[number];

/** Actions of the higher degrees (Pro only through the plan's document kinds). */
export const HIGHER_DEGREE_ACTIONS: ReadonlySet<FullDocumentAction> = new Set<FullDocumentAction>(["full-dissertation", "full-thesis"]);

/** Null: not offered (guided IT report and presentation flows, and the literature review's own action). */
const ACTION_BY_WORK_TYPE: Record<WorkType, FullDocumentAction | null> = {
  general: "full-document",
  "undergraduate-project": "full-project",
  "nd-project": "full-project",
  "masters-dissertation": "full-dissertation",
  "phd-thesis": "full-thesis",
  "research-proposal": "full-proposal",
  "grant-proposal": "full-proposal",
  "seminar-paper": "full-paper",
  "term-paper": "full-paper",
  "journal-article": "full-paper",
  "conference-paper": "full-paper",
  "technical-report": "full-paper",
  "case-study": "full-paper",
  "capstone-project": "full-project",
  "institution-document": "full-paper",
  "literature-review": null,
  "it-report": null,
  presentation: null,
};

export function fullDocumentActionFor(workType: string | null | undefined): FullDocumentAction | null {
  return ACTION_BY_WORK_TYPE[normaliseWorkType(workType)];
}

export function isFullDocumentAction(value: unknown): value is FullDocumentAction {
  return typeof value === "string" && (FULL_DOCUMENT_ACTIONS as readonly string[]).includes(value);
}

/** What `segmentShares` needs to know about each planned segment. */
export type ShareSegment = {
  key: string;
  kind: "write" | "fit_upload" | "check";
  /** The chapter's template word range; chapters are weighted by its midpoint. */
  wordRange?: [number, number] | null;
};

/** Fixed shares of the price, as fractions, for segments that are not chapters written from scratch. */
export const FIXED_SHARES = { fit_upload: 0.06, prelims: 0.04, abstract: 0.03, consistency: 0.05 } as const;

/** Midpoint used for a written chapter that has no word range. */
const DEFAULT_MIDPOINT = 1500;

function fixedShare(segment: ShareSegment): number | null {
  if (segment.kind === "fit_upload") return FIXED_SHARES.fit_upload;
  if (segment.key === "prelims") return FIXED_SHARES.prelims;
  if (segment.key === "abstract") return FIXED_SHARES.abstract;
  if (segment.kind === "check" || segment.key === "consistency") return FIXED_SHARES.consistency;
  return null;
}

/**
 * Splits a full document's price across its segments: each fitted upload about 6 %, the preliminary pages
 * about 4 %, the abstract about 3 %, the consistency pass about 5 %, and the rest across the written chapters
 * by the midpoint of their word ranges. Whole coins, summing exactly to the price (largest remainder).
 * `price` defaults to the configured default for `action`; pass the amount actually reserved
 * (`FullDocument.coinsReserved`) when it differs.
 */
export function segmentShares(action: FullDocumentAction, segments: ShareSegment[], price: number = ACTION_COST_DEFAULTS[action]): number[] {
  const total = Math.max(0, Math.round(price));
  if (!segments.length) return [];
  const fixed = segments.map(fixedShare);
  const chapterWeights = segments.map((s, i) => (fixed[i] === null ? Math.max(1, s.wordRange ? (s.wordRange[0] + s.wordRange[1]) / 2 : DEFAULT_MIDPOINT) : 0));
  const fixedSum = fixed.reduce<number>((sum, f) => sum + (f ?? 0), 0);
  const chapterSum = chapterWeights.reduce((sum, w) => sum + w, 0);

  let fractions: number[];
  if (chapterSum > 0 && fixedSum < 1) {
    fractions = segments.map((_, i) => fixed[i] ?? ((1 - fixedSum) * chapterWeights[i]) / chapterSum);
  } else {
    const sum = fixedSum || segments.length;
    fractions = segments.map((_, i) => (fixedSum ? (fixed[i] ?? 0) / sum : 1 / sum));
  }

  const exact = fractions.map((f) => f * total);
  const shares = exact.map(Math.floor);
  let left = total - shares.reduce((sum, n) => sum + n, 0);
  const order = exact.map((value, i) => ({ i, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) shares[order[k].i]++;
  return shares;
}
