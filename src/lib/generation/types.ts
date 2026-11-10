import type { QualityReport } from "@/lib/quality/types";
/** Client-safe types and constants shared by the generation routes, actions and output UI. */
import type { ReasonCode, WalletSummary } from "@/lib/billing/types";

export const OUTPUT_KINDS = ["lit-review", "background", "summary", "qa", "it-report", "presentation", "results", "discussion"] as const;
export type OutputKind = (typeof OUTPUT_KINDS)[number];
export type SummaryFormat = "basic" | "detailed" | "academic";

export const SUMMARY_FORMATS: SummaryFormat[] = ["basic", "detailed", "academic"];

/** Minimum sources per output kind: selected papers plus the project's ready uploaded files. */
export const MIN_SOURCES: Record<OutputKind, number> = {
  "lit-review": 3,
  background: 1,
  summary: 1,
  qa: 1,
  /** Built from the brief and uploads; papers are optional background. */
  "it-report": 0,
  /** Checked separately: at least one ready uploaded file. */
  presentation: 0,
  /** Built from computed statistics; selected papers are optional context. */
  results: 0,
  /** Computed statistics compared with at least one selected paper (uploaded files do not count). */
  discussion: 1,
};

/** Whether `papers` selected papers plus `files` ready uploads meet the minimum for `kind`. */
export function hasEnoughSources(kind: OutputKind, papers: number, files: number): boolean {
  if (kind === "discussion") return papers >= MIN_SOURCES.discussion;
  return papers + files >= MIN_SOURCES[kind];
}

/** Output kinds written from a computed analysis run. */
export const ANALYSIS_KINDS: ReadonlySet<OutputKind> = new Set<OutputKind>(["results", "discussion"]);

/** Keeps ingestion and prompt size bounded; users are asked to narrow larger selections. */
export const MAX_PAPERS = 20;

export const MAX_QUESTION_LENGTH = 1000;

/** Optional per-request instructions for a literature review or background. */
export const MAX_INSTRUCTIONS_LENGTH = 1000;

/** Task of the assembled full document (a hidden Generation opened from its full document page). */
export const FULL_DOCUMENT_TASK = "full-document";

/**
 * Generation rows that are never listed or opened as outputs: coin reservations for the project brief
 * ("extract-fields"), chapter rewrites ("edit"), which live under their parent output, and the segments
 * and assembled text of full documents, which live under their full document.
 */
export const HIDDEN_TASKS = [
  "extract-fields",
  "edit",
  "full-prelims",
  "full-chapter",
  "full-chapter-sonnet",
  "full-fit-upload",
  "full-abstract",
  "full-memory",
  "full-consistency",
  FULL_DOCUMENT_TASK,
];

/** Output kinds stored as a slide deck (JSON) rather than Markdown. */
export const DECK_KINDS: ReadonlySet<OutputKind> = new Set<OutputKind>(["presentation"]);

/** Output kinds that need a confirmed project brief. */
export const BRIEF_REQUIRED: ReadonlySet<OutputKind> = new Set<OutputKind>(["it-report"]);

/** Output kinds whose "## Chapter" sections can be rewritten one at a time. */
export const CHAPTER_KINDS: ReadonlySet<OutputKind> = new Set<OutputKind>(["it-report"]);

/** Optional per-request instructions for one chapter rewrite. */
export const MAX_REWRITE_INSTRUCTIONS_LENGTH = 1000;

/** Output kind of a stored `Generation.task`. */
export function outputKindOf(task: string): OutputKind {
  if (task.startsWith("paper-summary-")) return "summary";
  if (task === "lit-review" || task === "background" || task === "it-report" || task === "presentation") return task;
  if (task === "results-interpretation") return "results";
  if (task === "discussion") return "discussion";
  return "qa";
}

/** The name shown for an output: the user's own name, else the Q&A question, else the kind's name (`titles`). */
export function outputTitle(output: { title?: string | null; question?: string | null }, kind: OutputKind, titles: Record<OutputKind, string>): string {
  return output.title || (kind === "qa" && output.question ? output.question : titles[kind]);
}

export type GenerationStatus = "pending" | "streaming" | "validating" | "complete" | "flagged" | "failed" | "paused" | "cancelled";

export type Stage = "preparing" | "reading" | "writing" | "checking";
export const STAGES: Stage[] = ["preparing", "reading", "writing", "checking"];

/** Newline-delimited JSON events streamed by the generation routes. */
export type StreamEvent =
  | { type: "generation"; id: string }
  | { type: "stage"; stage: Stage; detail?: string }
  /** A new section (one per paper for summaries). */
  | { type: "section"; title: string }
  | { type: "delta"; text: string }
  /** The draft is being rewritten (citation check asked for one regeneration). */
  | { type: "reset" }
  /** `wallet` is the user's coins after the output was charged. */
  | { type: "done"; id: string; status: GenerationStatus; wallet?: WalletSummary }
  /** `reason` is set when the plan or coins did not allow the request. */
  | { type: "error"; message: string; reason?: ReasonCode };

/** "upload": a file the user uploaded into the project. "own": a work listed in the student's own uploaded chapter. */
export type SourceBasis = "pdf" | "abstract" | "upload" | "own" | "none";

/** Reference key of an uploaded file (`StoredReference.paperId` and cite tokens use it). */
export function fileRefKey(fileId: string): string {
  return `file:${fileId}`;
}

export function fileIdOfRef(key: string): string | null {
  return key.startsWith("file:") ? key.slice(5) : null;
}

/**
 * One entry of the reference list, built only from stored Paper metadata. Uploaded files are listed as
 * "Unpublished document: <file name>" with `paperId = file:<projectFileId>` and `basis = "upload"`.
 */
export type StoredReference = {
  paperId: string;
  inText: string;
  /** Corporate authors: the shorter label for mentions after the first ("WHO, 2004"). */
  inTextLater?: string;
  /** Harvard reference text. */
  text: string;
  title: string;
  doi: string | null;
  url: string | null;
  basis: SourceBasis;
  cited: boolean;
  /** Uploaded files with known details: author, year, title and source, printed like a paper in every style. */
  cite?: { authors: string[]; year: number; title: string; source: string | null; doi: string | null; volume?: string | null; issue?: string | null; pages?: string | null };
};

/**
 * Order of the sources offered to the writer (P1 = `paperIds[0]`, F1 = `fileIds[0]`), stored with the output
 * so a chapter rewrite can rebuild the same source numbering even after picks or files change.
 */
export type SourceOrder = { paperIds: string[]; fileIds: string[] };

export type StoredValidation = {
  ok: boolean;
  regenerated: boolean;
  totalRefs: number;
  validRefs: number;
  repairedRefs: number;
  invalidRefs: number;
  uncitedSentenceCount: number;
  sentenceCount: number;
  uncitedSentences: string[];
  freeformCitations: string[];
  unknownDois: string[];
  /** Papers with no retrievable text (cited only for metadata, never for findings). */
  papersWithoutText: string[];
  lowRelevance: boolean;
  /** Results analysis: figures in the text that match no computed value. */
  unmatchedNumbers?: string[];
  /** Priority tier: what the extra verification pass found (strict sourcing and the "please confirm" list). */
  quality?: QualityReport;
  /** Plain-language notes for the reader: retracted papers left out, output cut off at the length limit. */
  warnings?: string[];
};

/**
 * In `Generation.content`, each source marker is replaced by a token that carries the resolved
 * sources: `[[cite:<paperId>@<page or ->|<paperId>@-|!<invalid count>]]`.
 */
export const CITE_TOKEN_RE = /\[\[cite:([^\]]*)\]\]/g;

export type CiteToken = {
  refs: { paperId: string; page: number | null }[];
  invalid: number;
  /** Cite as "Odibo (2023)" rather than "(Odibo, 2023)"; written `~n` in the token. */
  narrative?: boolean;
};

export function parseCiteToken(body: string): CiteToken {
  const refs: CiteToken["refs"] = [];
  let invalid = 0;
  let narrative = false;
  for (const part of body.split("|")) {
    if (!part) continue;
    if (part.startsWith("!")) {
      invalid += Number(part.slice(1)) || 0;
      continue;
    }
    if (part === "~n") {
      narrative = true;
      continue;
    }
    const [paperId, page] = part.split("@");
    if (paperId) refs.push({ paperId, page: page && page !== "-" ? Number(page) : null });
  }
  return narrative ? { refs, invalid, narrative } : { refs, invalid };
}

export function formatCiteToken(token: CiteToken): string {
  const parts = token.refs.map((r) => `${r.paperId}@${r.page ?? "-"}`);
  if (token.invalid) parts.push(`!${token.invalid}`);
  if (token.narrative) parts.push("~n");
  return `[[cite:${parts.join("|")}]]`;
}
