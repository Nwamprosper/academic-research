/**
 * Splitting a drafted report into chapters and replacing one chapter in place. Works on both the raw
 * text (source markers) and the display text (cite tokens), since both keep the "## Chapter N:" headings.
 * Client-safe and pure.
 */
import type { ValidateOptions } from "@/lib/ai/citations";

export type ChapterPart = {
  /** "chapter-3", or "references" for the References heading. */
  id: string;
  number: number | null;
  title: string;
  /** The heading line exactly as written. */
  heading: string;
  /** Heading line plus body, without trailing blank lines. */
  text: string;
  /** Body without the heading. */
  body: string;
};

export type SplitReport = {
  /** Text before the first chapter heading (usually empty). */
  preamble: string;
  chapters: ChapterPart[];
};

const HEADING_RE = /^##[ \t]+(?:Chapter[ \t]+(\d+)[ \t]*[:.\u2013\u2014-][ \t]*(.+?)|(References))[ \t]*$/gim;

/** Splits Markdown at "## Chapter N: Title" and "## References" headings. */
export function splitChapters(markdown: string): SplitReport {
  const text = markdown.replace(/\r\n?/g, "\n");
  const matches = [...text.matchAll(HEADING_RE)];
  if (!matches.length) return { preamble: text.trim(), chapters: [] };
  const chapters: ChapterPart[] = [];
  const seen = new Set<string>();
  matches.forEach((match, i) => {
    const start = match.index!;
    const end = i + 1 < matches.length ? matches[i + 1].index! : text.length;
    const number = match[1] ? Number(match[1]) : null;
    let id = number != null ? `chapter-${number}` : "references";
    // A repeated heading keeps a unique id so replacing one never touches the other.
    for (let n = 2; seen.has(id); n++) id = `${number != null ? `chapter-${number}` : "references"}-${n}`;
    seen.add(id);
    const heading = match[0].trim();
    const chunk = text.slice(start, end).replace(/\s+$/, "");
    chapters.push({
      id,
      number,
      title: (match[2] ?? match[3]).trim(),
      heading,
      text: chunk,
      body: chunk.slice(match[0].length).trim(),
    });
  });
  return { preamble: text.slice(0, matches[0].index!).trim(), chapters };
}

export function joinChapters(report: SplitReport): string {
  return [report.preamble, ...report.chapters.map((c) => c.text)].filter(Boolean).join("\n\n");
}

export function findChapter(markdown: string, id: string): ChapterPart | null {
  return splitChapters(markdown).chapters.find((c) => c.id === id) ?? null;
}

/**
 * Makes sure a rewritten chapter starts with the original heading (the writer may drop or alter it)
 * and contains no other chapter headings.
 */
export function normaliseRewrittenChapter(original: ChapterPart, rewritten: string): string {
  let body = rewritten.replace(/\r\n?/g, "\n").trim();
  const parts = splitChapters(body);
  if (parts.chapters.length) {
    body = [parts.preamble, parts.chapters[0].body].filter(Boolean).join("\n\n");
  }
  return `${original.heading}\n\n${body.trim()}`;
}

/** Replaces chapter `id` with `chapterText`; returns null when the chapter is not in the report. */
export function replaceChapter(markdown: string, id: string, chapterText: string): string | null {
  const report = splitChapters(markdown);
  const index = report.chapters.findIndex((c) => c.id === id);
  if (index < 0) return null;
  const current = report.chapters[index];
  const replacement = splitChapters(chapterText).chapters[0];
  const next: ChapterPart = replacement
    ? { ...replacement, id: current.id, text: chapterText.replace(/\s+$/, "") }
    : { ...current, text: chapterText.replace(/\s+$/, ""), body: chapterText.trim() };
  const chapters = [...report.chapters];
  chapters[index] = next;
  return joinChapters({ preamble: report.preamble, chapters });
}

/** Chapters the user may rewrite (numbered chapters, not References). */
export function rewritableChapters(markdown: string): ChapterPart[] {
  return splitChapters(markdown).chapters.filter((c) => c.number != null);
}

/**
 * Citation check settings per task. Q&A may answer without citations; an IT report is built mostly from
 * the user's own details, so a report with no citations (or many uncited sentences) is valid, while any
 * marker it does contain must still resolve.
 */
export const IT_REPORT_MAX_UNCITED_RATIO = 0.7;

export function validationOptionsFor(task: string): ValidateOptions {
  // The student's own placement facts carry no labels, so an IT report may have no citations at all, but
  // most of its sentences must not be uncited claims: the same 0.7 ceiling as a discussion.
  if (task === "it-report") return { requireCitations: false, maxUncitedRatio: IT_REPORT_MAX_UNCITED_RATIO };
  // Figures are checked against the computed results instead.
  if (task === "results-interpretation") return { requireCitations: false, maxUncitedRatio: 1 };
  if (task === "qa") return { requireCitations: false };
  // Restated findings of the present study are uncited by design; every claim about a study still needs a label.
  if (task === "discussion") return { maxUncitedRatio: 0.7 };
  return {};
}
