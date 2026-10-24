/**
 * Full documents: client-safe types and constants shared by the planner, the runner, the actions and the
 * pages. A full document is written in segments (preliminary pages, chapters, fitted uploads, abstract,
 * consistency check), one segment per background invocation.
 */
import { z } from "zod";
import type { FullDocumentAction } from "@/lib/billing/full-document-pricing";
import { isMaterialsFirst, normaliseWorkType } from "@/lib/work-types";

export const STUDY_TYPES = ["quantitative", "qualitative", "mixed"] as const;
export type StudyType = (typeof STUDY_TYPES)[number];

/**
 * "preview": a Free-plan document stopped after its preview segments (the preliminary pages and the first
 * chapter); the rest stays locked until the student upgrades and continues the same document.
 */
export const DOCUMENT_STATUSES = ["setup", "running", "awaiting_upload", "awaiting_approval", "preview", "complete", "failed", "cancelled"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const FINISHED_STATUSES: ReadonlySet<string> = new Set(["complete", "failed", "cancelled"]);

/** Nothing runs on its own: finished, or a preview waiting for an upgrade. */
export function isSettled(status: string): boolean {
  return FINISHED_STATUSES.has(status) || status === "preview";
}

/** "locked": beyond a Free-plan preview; written only after an upgrade. */
export const SEGMENT_STATUSES = ["queued", "writing", "awaiting_upload", "awaiting_approval", "complete", "failed", "locked"] as const;
export type SegmentStatus = (typeof SEGMENT_STATUSES)[number];

export type SegmentKind = "write" | "fit_upload" | "check";

/** Higher-degree chapters may be rewritten (free) this many times before approval. */
export const MAX_SEGMENT_REWRITES = 2;
/** A segment is tried this many times before the document fails. */
export const MAX_SEGMENT_ATTEMPTS = 2;
/** Longest one segment may take: under the advance route's 300 s limit, so a slow stage fails visibly instead of being cut off. */
export const STAGE_TIMEOUT_MS = 240_000;
/** A segment still writing after this long was interrupted (the route limit plus a margin). */
export const STUCK_MS = 6 * 60 * 1000;
/** A running document with no segment writing and no change for this long lost its hand-off to the next segment. */
export const HANDOFF_IDLE_MS = 2 * 60 * 1000;
/** Hand-offs retried before the document fails with a message. */
export const MAX_HANDOFFS = 3;
/** A document still in "setup" after this long never finished starting. */
export const SETUP_STALE_MS = 5 * 60 * 1000;

/** Selected papers plus ready uploads needed before a higher-degree document can start. */
export const SOURCE_MINIMUM: Partial<Record<FullDocumentAction, number>> = {
  "full-dissertation": 15,
  "full-thesis": 25,
};
/** Every other full document needs at least this many sources. */
export const DEFAULT_SOURCE_MINIMUM = 3;

/** Materials-first documents need one source: an uploaded file, a picked paper or the student's description. */
export const MATERIALS_SOURCE_MINIMUM = 1;

export function sourceMinimum(action: FullDocumentAction, workType?: string | null): number {
  if (isMaterialsFirst(workType)) return MATERIALS_SOURCE_MINIMUM;
  return SOURCE_MINIMUM[action] ?? DEFAULT_SOURCE_MINIMUM;
}

/** What the student confirms in the setup screen. */
export const MAX_SETUP_TEXT = 1000;
const list = z.array(z.string().trim().min(1).max(400)).max(12);

export const setupInputSchema = z.object({
  studyType: z.enum(STUDY_TYPES),
  supervisor: z.string().trim().max(200).optional().default(""),
  researchQuestions: list.optional().default([]),
  hypotheses: list.optional().default([]),
  instructions: z.string().trim().max(MAX_SETUP_TEXT).optional().default(""),
  /** Write only the preliminary pages and the first `upTo` chapters now (paid plans; the rest can follow). */
  upTo: z.number().int().min(1).max(20).optional(),
});
export type SetupInput = z.infer<typeof setupInputSchema>;

/** Stored in `FullDocument.setup`: the confirmed setup plus what the runner froze at start. */
export type DocumentSetup = SetupInput & {
  /** Sources in the order every segment numbers them (P1 = paperIds[0], F1 = fileIds[0]). */
  sourceOrder: { paperIds: string[]; fileIds: string[] };
  /** Full price at start (to hold the remainder again after "Try again" or an upgrade from a preview). */
  price: number;
  /**
   * Only `previewKeys` are written until the student continues: a Free-plan preview (Chapter One), or the
   * chapters a paid student chose (`upTo`).
   */
  preview?: boolean;
  /** Testing only: scales every word range (never set from the setup screen). */
  lengthScale?: number;
};

export function readSetup(value: unknown): DocumentSetup {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<DocumentSetup>;
  const parsed = setupInputSchema.safeParse(raw);
  const base: SetupInput = parsed.success ? parsed.data : { studyType: "quantitative", supervisor: "", researchQuestions: [], hypotheses: [], instructions: "" };
  const order = raw.sourceOrder;
  const scale = typeof raw.lengthScale === "number" && raw.lengthScale > 0 && raw.lengthScale <= 1 ? raw.lengthScale : undefined;
  return {
    ...base,
    sourceOrder: {
      paperIds: Array.isArray(order?.paperIds) ? order.paperIds.filter((id): id is string => typeof id === "string") : [],
      fileIds: Array.isArray(order?.fileIds) ? order.fileIds.filter((id): id is string => typeof id === "string") : [],
    },
    price: typeof raw.price === "number" ? raw.price : 0,
    ...(raw.preview === true ? { preview: true } : {}),
    ...(scale ? { lengthScale: scale } : {}),
  };
}

/** Result of fitting an uploaded chapter to the template. */
export type FitChecks = {
  required_sections_present: boolean;
  missing_sections: string[];
  section_order_matches: boolean;
  tables_figures_captioned: boolean;
  objectives_addressed: boolean | null;
  suggestions: string[];
  /** The rewritten text changed or added a number, so the student's own text was kept under the headings. */
  kept_original: boolean;
};

/** Result of the consistency pass, shown on the progress page. */
export type ConsistencyChecks = {
  issues: { chapter: string; problem: string; fixed: boolean }[];
  placeholders: string[];
  numbering_ok: boolean;
};

/** The next-step option for a project whose work type offers a full document. */
export type FullDocumentOffer = {
  label: string;
  /** Short card title, e.g. "Full project". */
  title?: string;
  /** Price, "Available on Pro" or the status of the document in progress. */
  note: string;
  href: string;
  /** The plan does not include this document: the option opens the upgrade screen. */
  upgrade: boolean;
  /** Shown on the upgrade screen when `upgrade` is set. */
  upgradeMessage?: string;
  /** Sources (papers and files) the document is best built on; shown as its requirement. */
  minSources?: number;
};

/** "project" | "dissertation" | … — the noun of the next-step option and the page titles. */
export type DocumentNoun = "project" | "dissertation" | "thesis" | "proposal" | "paper" | "document";

export function documentNounFor(action: FullDocumentAction): DocumentNoun {
  switch (action) {
    case "full-project":
      return "project";
    case "full-dissertation":
      return "dissertation";
    case "full-thesis":
      return "thesis";
    case "full-proposal":
      return "proposal";
    case "full-paper":
      return "paper";
    case "full-document":
      return "document";
  }
}

/** Whether a work type's template has chapters ("## Chapter N: Title") rather than plain sections. */
export function isChapteredWorkType(workType: string | null | undefined): boolean {
  const type = normaliseWorkType(workType);
  return type === "undergraduate-project" || type === "nd-project" || type === "masters-dissertation" || type === "phd-thesis" || type === "research-proposal" || type === "grant-proposal" || type === "seminar-paper";
}
