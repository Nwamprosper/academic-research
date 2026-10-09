import { parseCitations, splitName, type CitationReport } from "@/lib/ai/citations";
import type { BuiltContext, ContextPaper } from "@/lib/rag/context";
import { QUALITY_COPY } from "@/lib/copy/quality";
import type { ConfirmItem, QualityReport } from "./types";

const DOI_FORMAT = /^10\.\d{4,9}\/\S+$/i;

/**
 * Metadata problems of one reference: author, year, title and DOI. The metadata comes from the source database
 * (never from the model), so these are gaps the student should know about, not invented corrections.
 */
export function referenceIssues(paper: ContextPaper["paper"], now = new Date()): string[] {
  const issues: string[] = [];
  const authors = paper.authors.filter((a) => splitName(a.name).surname.trim());
  if (!authors.length) issues.push(QUALITY_COPY.issue.author);
  if (paper.year == null) issues.push(QUALITY_COPY.issue.noYear);
  else if (!Number.isInteger(paper.year) || paper.year < 1000 || paper.year > now.getUTCFullYear() + 1) issues.push(QUALITY_COPY.issue.badYear(paper.year));
  if (paper.title.replace(/\s+/g, " ").trim().length < 8) issues.push(QUALITY_COPY.issue.title);
  if (!paper.doi) issues.push(QUALITY_COPY.issue.noDoi);
  else if (!DOI_FORMAT.test(paper.doi.trim())) issues.push(QUALITY_COPY.issue.badDoi(paper.doi));
  return issues;
}

/** Text of each retrieved passage by source id ("P3:c12"), read back from the sources block the writer was given. */
export function chunkTexts(ctx: BuiltContext): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of ctx.text.matchAll(/<chunk cite="\[([PF]\d+:c\d+)[^"]*"[^>]*>\n([\s\S]*?)\n<\/chunk>/g)) map.set(m[1], m[2]);
  return map;
}

const FIGURE_RE = /\b\d+(?:[.,]\d+)*%?/g;

/** Figures worth checking: decimals, percentages and numbers of 10 or more, but not four-digit years. */
function checkableFigures(sentence: string): string[] {
  return [...sentence.replace(/\[[^\]]*\]/g, "").matchAll(FIGURE_RE)]
    .map((m) => m[0])
    .filter((f) => !/^(?:1[5-9]|20)\d{2}$/.test(f) && (/[.%]/.test(f) || Number(f.replace(/,/g, "")) >= 10));
}

/** Cited sentences whose figures do not appear in the passages they cite. */
export function unmatchedFigures(text: string, ctx: BuiltContext): { sentence: string; figures: string[] }[] {
  const chunks = chunkTexts(ctx);
  if (!chunks.size) return [];
  const found: { sentence: string; figures: string[] }[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const ids = parseCitations(sentence).flatMap((m) => m.refs.filter((r) => r.chunkIndex != null).map((r) => `${r.prefix}${r.paperNumber}:c${r.chunkIndex}`));
    if (!ids.length) continue;
    const figures = checkableFigures(sentence);
    if (!figures.length) continue;
    const haystack = ids.map((id) => chunks.get(id) ?? "").join("\n");
    if (!haystack) continue;
    const missing = figures.filter((f) => !haystack.includes(f) && !haystack.includes(f.replace(/,/g, "")));
    if (!missing.length) continue;
    const shown = sentence.replace(/\s*\[[^\]]*\]/g, "").trim();
    found.push({ sentence: shown.length > 200 ? `${shown.slice(0, 197)}...` : shown, figures: missing });
  }
  return found.slice(0, 10);
}

/**
 * The extra verification pass for the priority tier: reference metadata, citations that match no supplied source,
 * figures not found in the cited passages, sources read from the abstract only, and claims strict mode left out.
 * Pure: every check runs in code over what was supplied; nothing is sent to a model.
 */
export function buildQualityReport(input: {
  text: string;
  ctx: BuiltContext;
  report: CitationReport;
  removed: string[];
  removedCount: number;
}): QualityReport {
  const { ctx, report } = input;
  const confirm: ConfirmItem[] = [];
  const cited = new Set(report.citedPaperIds);
  for (const p of ctx.papers.filter((p) => cited.has(p.paper.id))) {
    for (const issue of referenceIssues(p.paper)) confirm.push({ kind: "reference", text: QUALITY_COPY.confirm.reference(p.paper.title, issue) });
    if (p.basis === "abstract") confirm.push({ kind: "source", text: QUALITY_COPY.confirm.abstractOnly(p.paper.title) });
  }
  for (const c of report.freeformCitations) confirm.push({ kind: "citation", text: QUALITY_COPY.confirm.freeform(c) });
  for (const d of report.unknownDois) confirm.push({ kind: "citation", text: QUALITY_COPY.confirm.unknownDoi(d) });
  if (report.invalidRefs) confirm.push({ kind: "citation", text: QUALITY_COPY.confirm.invalidRefs(report.invalidRefs) });
  for (const f of unmatchedFigures(input.text, ctx)) confirm.push({ kind: "figure", text: QUALITY_COPY.confirm.figure(f.figures.join(", "), f.sentence) });
  if (input.removedCount) confirm.push({ kind: "claims", text: QUALITY_COPY.confirm.removed(input.removedCount) });
  return { tier: "priority", removed: input.removed, removedCount: input.removedCount, confirm: confirm.slice(0, 40) };
}

/** An estimate of the extra pass from the size of the job, as a phrase ("20 seconds", "2 minutes"). */
export function verifyEstimate(sentenceCount: number, sourceCount: number): string {
  const seconds = Math.min(600, Math.max(15, Math.round(10 + sentenceCount * 0.3 + sourceCount * 2)));
  if (seconds < 60) return QUALITY_COPY.seconds(Math.ceil(seconds / 5) * 5);
  return QUALITY_COPY.minutes(Math.max(1, Math.round(seconds / 60)));
}
