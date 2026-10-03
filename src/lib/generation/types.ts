/** Client-safe types and constants shared by the generation routes, actions and output UI. */

export type OutputKind = "lit-review" | "background" | "summary" | "qa";
export type SummaryFormat = "basic" | "detailed" | "academic";

export const SUMMARY_FORMATS: SummaryFormat[] = ["basic", "detailed", "academic"];

/** Minimum selected papers per output kind. */
export const MIN_PAPERS: Record<OutputKind, number> = {
  "lit-review": 3,
  background: 1,
  summary: 1,
  qa: 1,
};

/** Keeps ingestion and prompt size bounded; users are asked to narrow larger selections. */
export const MAX_PAPERS = 20;

export const MAX_QUESTION_LENGTH = 1000;

/** Output kind of a stored `Generation.task`. */
export function outputKindOf(task: string): OutputKind {
  if (task.startsWith("paper-summary-")) return "summary";
  if (task === "lit-review" || task === "background") return task;
  return "qa";
}

export type GenerationStatus = "pending" | "streaming" | "validating" | "complete" | "flagged" | "failed";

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
  | { type: "done"; id: string; status: GenerationStatus }
  | { type: "error"; message: string };

export type SourceBasis = "pdf" | "abstract" | "none";

/** One entry of the reference list, built only from stored Paper metadata. */
export type StoredReference = {
  paperId: string;
  inText: string;
  /** Harvard reference text. */
  text: string;
  title: string;
  doi: string | null;
  url: string | null;
  basis: SourceBasis;
  cited: boolean;
};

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
};

/**
 * In `Generation.content`, each source marker is replaced by a token that carries the resolved
 * sources: `[[cite:<paperId>@<page or ->|<paperId>@-|!<invalid count>]]`.
 */
export const CITE_TOKEN_RE = /\[\[cite:([^\]]*)\]\]/g;

export type CiteToken = { refs: { paperId: string; page: number | null }[]; invalid: number };

export function parseCiteToken(body: string): CiteToken {
  const refs: CiteToken["refs"] = [];
  let invalid = 0;
  for (const part of body.split("|")) {
    if (!part) continue;
    if (part.startsWith("!")) {
      invalid += Number(part.slice(1)) || 0;
      continue;
    }
    const [paperId, page] = part.split("@");
    if (paperId) refs.push({ paperId, page: page && page !== "-" ? Number(page) : null });
  }
  return { refs, invalid };
}

export function formatCiteToken(token: CiteToken): string {
  const parts = token.refs.map((r) => `${r.paperId}@${r.page ?? "-"}`);
  if (token.invalid) parts.push(`!${token.invalid}`);
  return `[[cite:${parts.join("|")}]]`;
}
