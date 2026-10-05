/** Shapes and limits shared by the corrections screen and the service. Client-safe. */

/** How the student pointed at the part to change. */
export type LocateBy = "page" | "photo" | "text" | "section";

/** One correction as the student gave it. */
export type CorrectionItem = {
  by: LocateBy;
  /** Printed page number (by "page"). */
  page?: number;
  /** Pasted text, or the printed text read from a photo. */
  text?: string;
  /** Handwritten notes read from a photo. */
  notes?: string[];
  /** Chosen section ids (by "section"). */
  sectionIds?: string[];
  /** What should change. */
  change: string;
};

export type SectionStatus = "queued" | "writing" | "done" | "failed";

/** One section of a round: what it was, what it became, and which corrections apply to it. */
export type RoundSection = {
  id: string;
  label: string;
  title: string;
  items: number[];
  status: SectionStatus;
  coins: number;
  startedAt?: string;
  generationId?: string;
  /** Display text before and after (for "What changed"). */
  before?: string;
  after?: string;
  error?: string;
};

export type RoundStatus = "running" | "complete" | "partial" | "failed";

/** What the screen shows of a round. */
export type RoundView = { id: string; status: RoundStatus; sections: RoundSection[]; coins: number; createdAt: string };

/** One section in the check before confirming. */
export type PreviewSection = { id: string; label: string; items: number[] };

/** Why a correction could not be placed. */
export type UnplacedReason = "no-page-map" | "page-not-found" | "no-match" | "locked" | "empty";

export type CorrectionPreview = {
  sections: PreviewSection[];
  unplaced: { item: number; reason: UnplacedReason }[];
  coinsEach: number;
  /** The page numbers refer to an export made before the document last changed. */
  staleMap: boolean;
  blocked: { reason: string; message: string } | null;
};

/** Outputs a correction can change: documents made in the app with "## " parts ("full-document" is a full document's hidden output). */
export const CORRECTABLE_TASKS = ["full-document", "it-report", "lit-review", "background"] as const;

export const correctionsHref = (projectId: string, outputId: string) => `/projects/${projectId}/outputs/${outputId}/corrections`;

export const CORRECTION_SECTION_PREFIX = "correction:";
export const MAX_CORRECTION_ITEMS = 20;
export const MAX_ROUND_SECTIONS = 12;
export const MAX_CHANGE_LENGTH = 2_000;
export const MAX_LOCATE_TEXT_LENGTH = 6_000;
export const MAX_PHOTOS_PER_READ = 5;
/** Photos read per user per day. */
export const DAILY_PHOTO_LIMIT = 30;
/** Sections rewritten at the same time in one round. */
export const ROUND_PARALLEL = 2;
/** A section still "writing" after this long is taken to have stopped and is queued again. */
export const STUCK_AFTER_MS = 6 * 60 * 1000;

/** Basic shape and length checks; the service re-checks everything. Returns the cleaned items or null. */
export function cleanItems(value: unknown): CorrectionItem[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_CORRECTION_ITEMS) return null;
  const items: CorrectionItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const by = r.by;
    if (by !== "page" && by !== "photo" && by !== "text" && by !== "section") return null;
    const change = typeof r.change === "string" ? r.change.trim() : "";
    if (change.length > MAX_CHANGE_LENGTH) return null;
    const text = typeof r.text === "string" ? r.text.trim().slice(0, MAX_LOCATE_TEXT_LENGTH) : undefined;
    const notes = Array.isArray(r.notes)
      ? r.notes.filter((n): n is string => typeof n === "string").map((n) => n.trim().slice(0, 500)).filter(Boolean).slice(0, 30)
      : undefined;
    const page = typeof r.page === "number" && Number.isInteger(r.page) && r.page > 0 && r.page < 10_000 ? r.page : undefined;
    const sectionIds = Array.isArray(r.sectionIds)
      ? [...new Set(r.sectionIds.filter((s): s is string => typeof s === "string" && /^p\d+(\.\d+)?$/.test(s)))].slice(0, MAX_ROUND_SECTIONS)
      : undefined;
    if (!change && !notes?.length) return null;
    items.push({ by, change, ...(page ? { page } : {}), ...(text ? { text } : {}), ...(notes?.length ? { notes } : {}), ...(sectionIds?.length ? { sectionIds } : {}) });
  }
  return items;
}
