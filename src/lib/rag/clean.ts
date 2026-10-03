import type { ExtractedPage } from "./types";

const REFERENCE_HEADING =
  /^(?:(?:\d+(?:\.\d+)*|[IVXL]+)\.?\s+)?(references|reference list|bibliography|works cited|literature cited|cited literature)\s*:?$/i;

/** Sections after which text is usually boilerplate rather than findings. */
const BOILERPLATE_HEADING =
  /^(?:(?:\d+(?:\.\d+)*|[IVXL]+)\.?\s+)?(acknowledge?ments?|funding(?: information| statement)?|conflicts? of interests?|competing interests?|declaration of (?:competing )?interests?|author contributions?|credit authorship contribution statement|data availability(?: statement)?|ethics (?:statement|approval)|supplementary (?:material|information))\s*:?$/i;

const RESUME_HEADING = /^(?:appendix|appendices)\b/i;

const BOILERPLATE_LINE = [
  /^page \d+(?: of \d+)?$/i,
  /^\d{1,4}$/,
  /^downloaded from\b/i,
  /\ball rights reserved\b/i,
  /^©|^\(c\)\s|^copyright\b/i,
  /^this article is protected by copyright/i,
  /^(?:received|accepted|published(?: online)?):?\s.*\d{4}/i,
  /^https?:\/\/(?:dx\.)?doi\.org\/\S+$/i,
  /^doi:\s*10\.\S+$/i,
  /^for personal use only/i,
];

export function normaliseText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\u00ad/g, "")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/([a-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function lineKey(line: string): string {
  return line.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}

/** Lines that recur at the top or bottom of many pages (running heads, journal footers). */
function repeatedEdgeLines(pages: string[][]): Set<string> {
  const counts = new Map<string, number>();
  for (const lines of pages) {
    const edges = new Set(
      [...lines.slice(0, 3), ...lines.slice(-3)]
        .filter((line) => line.length <= 120)
        .map(lineKey)
        .filter(Boolean),
    );
    for (const key of edges) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  return new Set([...counts].filter(([, n]) => n >= threshold).map(([key]) => key));
}

function isBoilerplateLine(line: string): boolean {
  return line.length < 200 && BOILERPLATE_LINE.some((re) => re.test(line));
}

export type CleanResult = {
  pages: ExtractedPage[];
  referencesRemoved: boolean;
  totalChars: number;
};

/**
 * Normalises extracted PDF text, removes running headers/footers and boilerplate lines, and drops
 * the references section plus acknowledgement/funding-style sections. Page numbers are kept.
 */
export function cleanPages(input: ExtractedPage[]): CleanResult {
  const split = input.map((p) => normaliseText(p.text).split("\n"));
  const repeated = repeatedEdgeLines(split);

  const totalChars = split.reduce((n, lines) => n + lines.reduce((m, l) => m + l.length + 1, 0), 0);
  let referenceStart: { page: number; line: number } | null = null;
  let before = 0;
  split.forEach((lines, pageIndex) => {
    lines.forEach((line, lineIndex) => {
      if (before / Math.max(totalChars, 1) >= 0.3 && REFERENCE_HEADING.test(line.trim())) {
        referenceStart = { page: pageIndex, line: lineIndex };
      }
      before += line.length + 1;
    });
  });

  let skipping = false;
  let inReferences = false;
  const pages: ExtractedPage[] = [];
  split.forEach((lines, pageIndex) => {
    const kept: string[] = [];
    lines.forEach((raw, lineIndex) => {
      const line = raw.trim();
      const start = referenceStart as { page: number; line: number } | null;
      if (start && pageIndex === start.page && lineIndex === start.line) inReferences = true;
      if (inReferences) {
        if (RESUME_HEADING.test(line) && line.length < 80) inReferences = false;
        else return;
      }
      if (BOILERPLATE_HEADING.test(line)) {
        skipping = true;
        return;
      }
      if (skipping) {
        if (looksLikeHeading(line)) skipping = false;
        else return;
      }
      if (!line) {
        kept.push("");
        return;
      }
      if (repeated.has(lineKey(line)) || isBoilerplateLine(line)) return;
      kept.push(line);
    });
    const text = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    pages.push({ page: input[pageIndex].page, text });
  });

  return {
    pages,
    referencesRemoved: referenceStart !== null,
    totalChars: pages.reduce((n, p) => n + p.text.length, 0),
  };
}

const KNOWN_SECTIONS =
  /^(abstract|introduction|background|literature review|related work|theoretical framework|conceptual framework|methods?|methodology|materials and methods|research design|study design|participants|data collection|data analysis|results?|findings|discussion|results and discussion|conclusions?|concluding remarks|limitations|recommendations|implications|future (?:work|research)|summary|appendix\b.*)$/i;

/** Short standalone line that reads like a section heading. */
export function looksLikeHeading(line: string): boolean {
  const text = line.trim();
  if (!text || text.length > 90 || /[.,;:]$/.test(text)) return false;
  const words = text.split(/\s+/);
  if (words.length > 12) return false;
  const stripped = text.replace(/^(?:\d+(?:\.\d+)*\.?|[IVXL]+\.)\s+/, "");
  if (KNOWN_SECTIONS.test(stripped)) return true;
  if (/^(?:\d+(?:\.\d+)*\.?|[IVXL]+\.)\s+[A-Z]/.test(text) && words.length <= 10) return true;
  return /[A-Z]{2}/.test(text) && text === text.toUpperCase() && words.length <= 8 && /^[A-Z0-9\s&:,'()-]+$/.test(text);
}
