/**
 * Fitting a chapter the student uploaded (Chapters Three and Four, a PhD's own Chapter Five) to the
 * template: the writer restructures it under the template's section titles and order and polishes the
 * grammar only. These helpers parse its answer, check the structure in code, add visible placeholders
 * for missing sections, and guard the student's facts: any number in the result that is not in the
 * upload means the rewrite changed a fact, so the student's own text is kept under the template headings
 * instead. Pure and client-safe.
 */
import type { PlannedSection } from "./plan";
import type { FitChecks } from "./types";

export const CHECKS_MARKER = "===CHECKS===";

/** "[Add: Validity and Reliability of the Instrument]" */
export const missingPlaceholder = (title: string) => `[Add: ${title}]`;

export type ParsedFit = { markdown: string; checks: Partial<FitChecks> & { objectives_addressed?: boolean | null } };

/** Splits the writer's answer into the chapter and its checks JSON (missing or broken JSON: no checks). */
export function parseFitOutput(text: string): ParsedFit {
  const at = text.lastIndexOf(CHECKS_MARKER);
  const markdown = (at >= 0 ? text.slice(0, at) : text).replace(/^```(?:markdown)?\s*\n|\n```\s*$/g, "").trim();
  if (at < 0) return { markdown, checks: {} };
  const tail = text.slice(at + CHECKS_MARKER.length);
  const start = tail.indexOf("{");
  const end = tail.lastIndexOf("}");
  if (start < 0 || end <= start) return { markdown, checks: {} };
  try {
    const raw = JSON.parse(tail.slice(start, end + 1)) as Record<string, unknown>;
    const checks: ParsedFit["checks"] = {};
    if (typeof raw.tables_figures_captioned === "boolean") checks.tables_figures_captioned = raw.tables_figures_captioned;
    if (typeof raw.objectives_addressed === "boolean") checks.objectives_addressed = raw.objectives_addressed;
    if (Array.isArray(raw.suggestions)) {
      checks.suggestions = raw.suggestions.filter((s): s is string => typeof s === "string" && s.trim().length > 0).map((s) => s.trim().slice(0, 300)).slice(0, 8);
    }
    return { markdown, checks };
  } catch {
    return { markdown, checks: {} };
  }
}

/* ---------------------------------------------------------------- numbers guard */

const NUMBER_RE = /\d+(?:[.,]\d+)*/g;
/** Caption numbers ("Table 4.1") and section numbers in headings may be added by the fit; they are not facts. */
const CAPTION_NUMBER_RE = /\b(?:Table|Figure|Fig\.|Chapter|Section|Appendix)\s+\d+(?:\.\d+)*/gi;

function numbers(text: string): string[] {
  const body = text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n")
    .replace(/\[Add:[^\]]*\]/g, "")
    .replace(CAPTION_NUMBER_RE, "");
  return [...body.matchAll(NUMBER_RE)].map((m) => m[0]);
}

const canonical = (n: string) => {
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) ? n.replace(/,/g, "") : n.replace(/,/g, ".");
  const value = Number(plain);
  return Number.isFinite(value) ? String(value) : plain;
};

/** Numbers in `output` (outside headings, captions and placeholders) that do not appear in `input`. */
export function addedNumbers(input: string, output: string): string[] {
  const known = new Set<string>();
  for (const n of [...input.matchAll(NUMBER_RE)].map((m) => m[0])) {
    known.add(n);
    known.add(canonical(n));
  }
  const added: string[] = [];
  for (const n of numbers(output)) {
    if (known.has(n) || known.has(canonical(n))) continue;
    if (!added.includes(n)) added.push(n);
  }
  return added;
}

/* ---------------------------------------------------------------- structure */

const normTitle = (s: string) =>
  s
    .toLowerCase()
    .replace(/^\s*(chapter\s+\S+\s*[:.\-–—]?\s*)?(\d+(\.\d+)*[.)]?\s*)?/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const tokens = (s: string) => new Set(normTitle(s).split(" ").filter((t) => t.length > 2 && t !== "and" && t !== "the"));

/** Whether a heading in the text stands for a template section (same words, or most of them). */
export function headingMatches(heading: string, title: string): boolean {
  const a = normTitle(heading);
  const b = normTitle(title);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const ta = tokens(heading);
  const tb = tokens(title);
  if (!tb.size) return false;
  let shared = 0;
  for (const t of tb) if (ta.has(t)) shared++;
  return shared / tb.size >= 0.6;
}

/** Level-3+ headings of a chapter, in order. */
export function headingsOf(markdown: string): string[] {
  return [...markdown.matchAll(/^#{3,6}[ \t]+(.+?)[ \t]*$/gm)].map((m) => m[1]);
}

const topLevel = (sections: PlannedSection[]) => sections.filter((s) => s.requirement !== "optional");

/** Template sections found as headings, which are missing, and whether those found keep the template's order. */
export function structureChecks(markdown: string, sections: PlannedSection[]) {
  const headings = headingsOf(markdown);
  const positions: number[] = [];
  const missing: string[] = [];
  for (const section of topLevel(sections)) {
    const index = headings.findIndex((h) => headingMatches(h, section.title));
    if (index < 0) missing.push(section.title);
    else positions.push(index);
  }
  const ordered = positions.every((p, i) => i === 0 || p > positions[i - 1]);
  return { missing, ordered };
}

/** Whether every Markdown table has a "Table N" caption line just above it. */
export function tablesCaptioned(markdown: string): boolean {
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const isTableStart = /^\s*\|/.test(lines[i]) && (i === 0 || !/^\s*\|/.test(lines[i - 1]));
    if (!isTableStart) continue;
    let j = i - 1;
    while (j >= 0 && !lines[j].trim()) j--;
    if (j < 0 || !/^\s*\**\s*Table\s+\d/i.test(lines[j])) return false;
  }
  return true;
}

/** Adds a heading with a visible placeholder for each missing section, at the end of the chapter. */
export function addMissingPlaceholders(markdown: string, missing: string[]): string {
  if (!missing.length) return markdown.trim();
  return [markdown.trim(), ...missing.map((title) => `### ${title}\n\n${missingPlaceholder(title)}`)].join("\n\n");
}

/**
 * The student's own text, unchanged, under the chapter heading: their headings become level-3 (so the
 * template's numbering applies) and missing template sections get placeholders. Used when the rewrite
 * cannot be trusted.
 */
export function keepOriginal(heading: string, original: string, sections: PlannedSection[]): string {
  const body = original
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line) => !/^\s*#{1,2}\s+chapter\b/i.test(line))
    .map((line) => line.replace(/^\s*#{1,2}(\s+)/, "###$1"))
    .join("\n")
    .trim();
  const { missing } = structureChecks(body, sections);
  return addMissingPlaceholders(`${heading}\n\n${body}`, missing);
}

/** Ensures the fitted chapter starts with the chapter heading and has no other chapter headings. */
export function withChapterHeading(heading: string, markdown: string): string {
  const body = markdown
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line) => !/^\s*#{1,2}\s+/.test(line))
    .join("\n")
    .trim();
  return `${heading}\n\n${body}`;
}

/**
 * Final fitted chapter and its checks: the rewrite when it kept every number, else the original; then
 * placeholders for missing sections and the structure checks recomputed on the result.
 */
export function finishFit(input: {
  heading: string;
  original: string;
  output: string;
  sections: PlannedSection[];
  /** No memory of objectives yet: the objectives check is not applicable. */
  hasObjectives: boolean;
}): { markdown: string; checks: FitChecks; added: string[] } {
  const parsed = parseFitOutput(input.output);
  const fitted = withChapterHeading(input.heading, parsed.markdown);
  const added = addedNumbers(input.original, fitted);
  const keep = added.length > 0 || !parsed.markdown.trim();
  let markdown = keep ? keepOriginal(input.heading, input.original, input.sections) : fitted;
  const before = structureChecks(markdown, input.sections);
  markdown = addMissingPlaceholders(markdown, before.missing);
  return {
    markdown,
    added,
    checks: {
      required_sections_present: before.missing.length === 0,
      missing_sections: before.missing,
      section_order_matches: before.ordered,
      tables_figures_captioned: tablesCaptioned(markdown) && parsed.checks.tables_figures_captioned !== false,
      objectives_addressed: input.hasObjectives ? (parsed.checks.objectives_addressed ?? null) : null,
      suggestions: parsed.checks.suggestions ?? [],
      kept_original: keep,
    },
  };
}
