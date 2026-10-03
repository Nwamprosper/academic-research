import type { BuiltContext, ContextPaper, SourceRef } from "@/lib/rag/context";
import { splitSentences } from "@/lib/rag/chunk";

export type ParsedRef = {
  raw: string;
  paperNumber: number;
  chunkIndex: number | null;
  page: number | null;
  pageEnd: number | null;
};

export type ParsedMarker = {
  raw: string;
  start: number;
  end: number;
  refs: ParsedRef[];
  /** Pieces inside the brackets that looked like a citation but could not be parsed. */
  malformed: string[];
};

const MARKER_RE = /\[\s*(P\d+\b[^\]\n]{0,240})\]/g;
const REF_RE = /^P(\d+)(?:\s*:\s*c(\d+))?(?:\s*,?\s*pp?\.\s*(\d+)(?:\s*[-\u2013]\s*(\d+))?)?$/i;

/** Finds `[P3:c12 p.5]`, `[P3:c12]`, `[P3]` and grouped `[P1:c2 p.3; P4:c1]` markers. */
export function parseCitations(text: string): ParsedMarker[] {
  const markers: ParsedMarker[] = [];
  for (const match of text.matchAll(MARKER_RE)) {
    const refs: ParsedRef[] = [];
    const malformed: string[] = [];
    for (const piece of match[1].split(/\s*[;,]\s*(?=P\d)/i)) {
      const trimmed = piece.trim().replace(/[;,]$/, "");
      const m = REF_RE.exec(trimmed);
      if (!m) {
        malformed.push(trimmed);
        continue;
      }
      refs.push({
        raw: trimmed,
        paperNumber: Number(m[1]),
        chunkIndex: m[2] != null ? Number(m[2]) : null,
        page: m[3] != null ? Number(m[3]) : null,
        pageEnd: m[4] != null ? Number(m[4]) : null,
      });
    }
    markers.push({ raw: match[0], start: match.index!, end: match.index! + match[0].length, refs, malformed });
  }
  return markers;
}

export type InvalidReason = "unknown_paper" | "unknown_chunk" | "page_mismatch" | "no_source_text" | "malformed";

export type CheckedRef = ParsedRef & {
  status: "valid" | "repaired" | "invalid";
  reason: InvalidReason | null;
  paperId: string | null;
  chunkId: string | null;
  /** Page to display (the chunk's real page when the model's page was repaired). */
  resolvedPage: number | null;
  source: SourceRef | null;
};

export type CheckedMarker = Omit<ParsedMarker, "refs"> & { refs: CheckedRef[] };

export type CitationRow = {
  marker: string;
  paperId: string | null;
  chunkId: string | null;
  page: number | null;
  valid: boolean;
};

export type CitationReport = {
  markers: CheckedMarker[];
  totalRefs: number;
  validRefs: number;
  repairedRefs: number;
  invalidRefs: number;
  paperLevelRefs: number;
  invalidRatio: number;
  citedPaperIds: string[];
  uncitedPaperIds: string[];
  /** Substantive sentences with no marker (first 20). */
  uncitedSentences: string[];
  uncitedSentenceCount: number;
  sentenceCount: number;
  /** Paragraphs with no marker at all; background requires every paragraph to be traceable. */
  uncitedParagraphCount: number;
  /** Author-year citations the model wrote itself (it must not). */
  freeformCitations: string[];
  /** DOIs in the text that belong to no paper in the context. */
  unknownDois: string[];
  /** Rows for `GenerationCitation`. */
  rows: CitationRow[];
  ok: boolean;
  shouldRegenerate: boolean;
};

export type ValidateOptions = {
  /** Fix a wrong page when paper + chunk are right (default true). */
  repairPages?: boolean;
  /** Regenerate when more than this share of refs is invalid (default 0.2). */
  maxInvalidRatio?: number;
  /** Regenerate when more than this share of substantive sentences is uncited (default 0.5). */
  maxUncitedRatio?: number;
  /** Q&A may legitimately answer "not addressed" without citations (default true). */
  requireCitations?: boolean;
};

const HEDGE_RE =
  /not reported in the source|not reported|do(?:es)? not (?:report|address|provide|state|mention)|insufficient|cannot be determined|no (?:information|evidence) (?:is|was) (?:provided|available)|based on (?:the )?abstract only|beyond the scope/i;

function checkRef(ref: ParsedRef, ctx: BuiltContext, repairPages: boolean): CheckedRef {
  const paper: ContextPaper | undefined = ctx.papers.find((p) => p.number === ref.paperNumber);
  const base = { ...ref, paperId: paper?.paper.id ?? null, chunkId: null, resolvedPage: null, source: null };
  if (!paper) return { ...base, status: "invalid", reason: "unknown_paper" };

  if (ref.chunkIndex == null) {
    if (paper.basis === "none") return { ...base, status: "invalid", reason: "no_source_text" };
    return { ...base, status: "valid", reason: null, resolvedPage: ref.page };
  }

  const source = ctx.sources.find((s) => s.paperNumber === ref.paperNumber && s.chunkIndex === ref.chunkIndex);
  if (!source) return { ...base, status: "invalid", reason: "unknown_chunk" };

  const withSource = { ...base, chunkId: source.chunkId, source };
  if (ref.page == null) return { ...withSource, status: "valid", reason: null, resolvedPage: source.page };

  const end = source.pageEnd ?? source.page;
  const inRange = source.page != null && end != null && ref.page >= source.page && ref.page <= end;
  if (inRange) return { ...withSource, status: "valid", reason: null, resolvedPage: ref.page };
  if (repairPages) return { ...withSource, status: "repaired", reason: "page_mismatch", resolvedPage: source.page };
  return { ...withSource, status: "invalid", reason: "page_mismatch" };
}

const FREEFORM_RE =
  /\(\s*(?:e\.g\.,?\s*|see\s+)?[A-Z][\p{L}'\u2019-]+(?:\s+et\s+al\.?)?(?:\s+(?:and|&)\s+[A-Z][\p{L}'\u2019-]+)?,?\s+(?:19|20)\d{2}[a-z]?\b[^()]*\)/gu;
const DOI_RE = /\b10\.\d{4,9}\/[^\s"<>\]\[()]+/gi;

function normaliseDoi(doi: string): string {
  return doi.toLowerCase().replace(/[.,;:]+$/, "");
}

/** Moves a marker written after the full stop back before it, so it stays with its sentence. */
function attachTrailingMarkers(text: string): string {
  return text.replace(/([.!?])\s*((?:\[\s*P\d[^\]\n]*\]\s*)+)/g, (_, stop: string, markers: string) => ` ${markers.trim()}${stop} `);
}

/**
 * Display equations and table rows are working, not claims, so they are left out of the
 * uncited-sentence check; inline math counts as one word so its dots and spaces do not split sentences.
 */
function withoutMath(text: string): string {
  return text
    .replace(/\$\$[\s\S]*?\$\$/g, "\n\n")
    .replace(/(?<![\\$])\$(?!\$)[^$\n]+?\$/g, "MATH");
}

function substantiveSentences(text: string): { sentences: string[]; paragraphs: string[] } {
  const paragraphs = withoutMath(text)
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !/^#{1,6}\s/.test(p) && !/^\*\*[^*]+\*\*:?$/.test(p) && !/^[-*_]{3,}$/.test(p))
    .filter((p) => !p.split("\n").every((line) => /^\s*\|/.test(line)));
  const sentences = paragraphs
    .flatMap((p) => p.split("\n"))
    .filter((line) => !/^\s*\|/.test(line))
    .map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").replace(/^#{1,6}\s.*$/, "").trim())
    .filter(Boolean)
    .flatMap((line) => splitSentences(attachTrailingMarkers(line)));
  return { sentences, paragraphs };
}

/** Parses and checks every citation in model output against the sources actually provided. */
export function validateCitations(text: string, ctx: BuiltContext, options: ValidateOptions = {}): CitationReport {
  const repairPages = options.repairPages ?? true;
  const maxInvalidRatio = options.maxInvalidRatio ?? 0.2;
  const maxUncitedRatio = options.maxUncitedRatio ?? 0.5;
  const requireCitations = options.requireCitations ?? true;

  const markers: CheckedMarker[] = parseCitations(text).map((marker) => ({
    ...marker,
    refs: [
      ...marker.refs.map((ref) => checkRef(ref, ctx, repairPages)),
      ...marker.malformed.map(
        (raw): CheckedRef => ({
          raw,
          paperNumber: 0,
          chunkIndex: null,
          page: null,
          pageEnd: null,
          status: "invalid",
          reason: "malformed",
          paperId: null,
          chunkId: null,
          resolvedPage: null,
          source: null,
        }),
      ),
    ],
  }));

  const refs = markers.flatMap((m) => m.refs);
  const invalidRefs = refs.filter((r) => r.status === "invalid").length;
  const cited = new Set(refs.filter((r) => r.status !== "invalid" && r.paperId).map((r) => r.paperId!));

  const { sentences, paragraphs } = substantiveSentences(text);
  const needsCitation = sentences.filter((s) => s.split(/\s+/).length >= 8 && !HEDGE_RE.test(s));
  const uncited = needsCitation.filter((s) => !/\[\s*P\d/.test(s));
  const uncitedParagraphCount = paragraphs.filter(
    (p) => p.split(/\s+/).length >= 25 && !/\[\s*P\d/.test(p) && !HEDGE_RE.test(p),
  ).length;

  const knownDois = new Set(ctx.papers.map((p) => p.paper.doi).filter(Boolean).map((d) => normaliseDoi(d!)));
  const unknownDois = [...new Set([...text.matchAll(DOI_RE)].map((m) => normaliseDoi(m[0])))].filter(
    (doi) => !knownDois.has(doi),
  );
  const freeformCitations = [...text.matchAll(FREEFORM_RE)].map((m) => m[0]);

  const invalidRatio = refs.length ? invalidRefs / refs.length : 0;
  const uncitedRatio = needsCitation.length ? uncited.length / needsCitation.length : 0;
  const missingAll = requireCitations && refs.length === 0 && needsCitation.length > 0;

  return {
    markers,
    totalRefs: refs.length,
    validRefs: refs.filter((r) => r.status === "valid").length,
    repairedRefs: refs.filter((r) => r.status === "repaired").length,
    invalidRefs,
    paperLevelRefs: refs.filter((r) => r.status !== "invalid" && r.chunkIndex == null).length,
    invalidRatio,
    citedPaperIds: [...cited],
    uncitedPaperIds: ctx.papers.map((p) => p.paper.id).filter((id) => !cited.has(id)),
    uncitedSentences: uncited.slice(0, 20),
    uncitedSentenceCount: uncited.length,
    sentenceCount: needsCitation.length,
    uncitedParagraphCount,
    freeformCitations,
    unknownDois,
    rows: refs.map((r) => ({
      marker: r.raw,
      paperId: r.paperId,
      chunkId: r.chunkId,
      page: r.resolvedPage,
      valid: r.status !== "invalid",
    })),
    ok:
      invalidRefs === 0 &&
      !missingAll &&
      freeformCitations.length === 0 &&
      unknownDois.length === 0 &&
      uncitedRatio <= maxUncitedRatio,
    shouldRegenerate: missingAll || invalidRatio > maxInvalidRatio || uncitedRatio > maxUncitedRatio,
  };
}

/** Walks a structured output and validates the citations found in all of its strings. */
export function validateStructuredCitations(data: unknown, ctx: BuiltContext, options?: ValidateOptions): CitationReport {
  return validateCitations(collectStrings(data).join("\n\n"), ctx, options);
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(collectStrings);
  return [];
}

// ---------------------------------------------------------------------------------------------
// Author-year rendering and reference list (built only from Paper metadata)
// ---------------------------------------------------------------------------------------------

const PARTICLES = new Set(["van", "von", "der", "den", "de", "del", "della", "da", "di", "du", "la", "le", "dos", "das", "ter", "ten", "bin", "al", "el"]);

export function splitName(name: string): { surname: string; initials: string } {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.includes(",")) {
    const [surname, given = ""] = clean.split(",", 2).map((s) => s.trim());
    return { surname, initials: initialsOf(given) };
  }
  const tokens = clean.split(" ");
  if (tokens.length === 1) return { surname: tokens[0], initials: "" };
  let start = tokens.length - 1;
  while (start > 1 && PARTICLES.has(tokens[start - 1].toLowerCase())) start--;
  return { surname: tokens.slice(start).join(" "), initials: initialsOf(tokens.slice(0, start).join(" ")) };
}

function initialsOf(given: string): string {
  return given
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((part) =>
      part
        .split("-")
        .map((p) => `${p[0].toUpperCase()}.`)
        .join("-"),
    )
    .join("");
}

function authorLabel(authors: { name: string }[]): string {
  if (!authors.length) return "Anon.";
  const surnames = authors.map((a) => splitName(a.name).surname);
  if (surnames.length === 1) return surnames[0];
  if (surnames.length === 2) return `${surnames[0]} and ${surnames[1]}`;
  return `${surnames[0]} et al.`;
}

/** In-text labels per paper ("Smith et al., 2021"), with a/b suffixes for clashes. */
export function buildInTextLabels(papers: ContextPaper[]): Map<number, string> {
  const base = new Map<number, string>();
  const groups = new Map<string, number[]>();
  for (const p of papers) {
    const label = `${authorLabel(p.paper.authors)}, ${p.paper.year ?? "n.d."}`;
    base.set(p.number, label);
    const list = groups.get(label) ?? [];
    list.push(p.number);
    groups.set(label, list);
  }
  const labels = new Map<number, string>();
  for (const [label, numbers] of groups) {
    numbers
      .sort((a, b) => a - b)
      .forEach((n, i) => labels.set(n, numbers.length > 1 ? `${label}${String.fromCharCode(97 + (i % 26))}` : label));
  }
  return labels;
}

export type ReferenceEntry = {
  paperId: string;
  paperNumber: number;
  inText: string;
  /** Formatted reference (Harvard style), built only from stored metadata. */
  text: string;
  doi: string | null;
  url: string | null;
  basis: ContextPaper["basis"];
};

export function formatReference(p: ContextPaper, inText: string): string {
  const { paper } = p;
  const names = paper.authors.map((a) => {
    const { surname, initials } = splitName(a.name);
    return initials ? `${surname}, ${initials}` : surname;
  });
  const shown = names.length > 10 ? [...names.slice(0, 10), "et al."] : names;
  const authors =
    shown.length === 0
      ? "Anon."
      : shown.length === 1
        ? shown[0]
        : `${shown.slice(0, -1).join(", ")}${shown[shown.length - 1] === "et al." ? ", " : " and "}${shown[shown.length - 1]}`;
  const suffix = /[a-z]$/.exec(inText)?.[0] ?? "";
  const year = `${paper.year ?? "n.d."}${suffix}`;
  const title = paper.title.replace(/\s+/g, " ").trim().replace(/[.]$/, "");
  const venue = paper.venue ? ` ${paper.venue}.` : "";
  const link = paper.doi ? ` https://doi.org/${paper.doi}` : paper.landingUrl ? ` Available at: ${paper.landingUrl}` : "";
  return `${authors} (${year}) ${title}.${venue}${link}`.trim();
}

export type RenderOptions = {
  /** Invalid refs: remove them, or replace with a visible flag (default "flag"). */
  invalid?: "strip" | "flag";
  flagText?: string;
};

export type RenderResult = {
  text: string;
  references: ReferenceEntry[];
  report: CitationReport;
};

function formatGroup(refs: CheckedRef[], labels: Map<number, string>): string {
  const byPaper = new Map<number, Set<number>>();
  for (const ref of refs) {
    const pages = byPaper.get(ref.paperNumber) ?? new Set<number>();
    if (ref.resolvedPage != null) pages.add(ref.resolvedPage);
    byPaper.set(ref.paperNumber, pages);
  }
  const parts = [...byPaper].map(([n, pages]) => {
    const sorted = [...pages].sort((a, b) => a - b);
    const pageText = sorted.length === 0 ? "" : sorted.length === 1 ? `, p. ${sorted[0]}` : `, pp. ${sorted.join(", ")}`;
    return `${labels.get(n)}${pageText}`;
  });
  return `(${parts.join("; ")})`;
}

/**
 * Replaces source markers with author-year citations and builds the reference list from the
 * cited papers' metadata only. Invalid citations are stripped or flagged.
 */
export function renderCitations(
  text: string,
  ctx: BuiltContext,
  options: RenderOptions & ValidateOptions = {},
): RenderResult {
  const report = validateCitations(text, ctx, options);
  const labels = buildInTextLabels(ctx.papers);
  const flag = options.flagText ?? "[unsupported citation]";
  const mode = options.invalid ?? "flag";

  let out = text;
  for (const marker of [...report.markers].sort((a, b) => b.start - a.start)) {
    const good = marker.refs.filter((r) => r.status !== "invalid");
    const bad = marker.refs.length - good.length;
    const pieces: string[] = [];
    if (good.length) pieces.push(formatGroup(good, labels));
    if (bad && mode === "flag") pieces.push(flag);
    let start = marker.start;
    if (!pieces.length) while (start > 0 && out[start - 1] === " ") start--;
    out = out.slice(0, start) + pieces.join(" ") + out.slice(marker.end);
  }

  const cited = new Set(report.citedPaperIds);
  const references = ctx.papers
    .filter((p) => cited.has(p.paper.id))
    .map((p): ReferenceEntry => {
      const inText = labels.get(p.number)!;
      return {
        paperId: p.paper.id,
        paperNumber: p.number,
        inText,
        text: formatReference(p, inText),
        doi: p.paper.doi,
        url: p.paper.doi ? `https://doi.org/${p.paper.doi}` : p.paper.landingUrl,
        basis: p.basis,
      };
    })
    .sort((a, b) => a.text.localeCompare(b.text, "en-GB"));

  return { text: out, references, report };
}

/** Renders every string in a structured output and returns one shared reference list. */
export function renderStructuredCitations<T>(
  data: T,
  ctx: BuiltContext,
  options: RenderOptions & ValidateOptions = {},
): { data: T; references: ReferenceEntry[]; report: CitationReport } {
  const report = validateStructuredCitations(data, ctx, options);
  const map = (value: unknown): unknown => {
    if (typeof value === "string") return renderCitations(value, ctx, options).text;
    if (Array.isArray(value)) return value.map(map);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, map(v)]));
    }
    return value;
  };
  const references = renderCitations(collectStrings(data).join("\n\n"), ctx, options).references;
  return { data: map(data) as T, references, report };
}
