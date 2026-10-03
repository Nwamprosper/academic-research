import type { OutputKind } from "@/lib/generation/types";

/** Preliminary pages that can appear between the title page and the first chapter, in printed order. */
export const FRONT_PAGES = ["certification", "approval", "dedication", "acknowledgements", "abstract", "contents", "tables", "figures"] as const;
export type FrontPage = (typeof FRONT_PAGES)[number];

export type FontChoice = "times" | "arial";

export type DocumentFormat = {
  page: "Letter" | "A4";
  /** Inches. */
  margins: { top: number; right: number; bottom: number; left: number };
  font: FontChoice;
  sizePt: number;
  /** CSS line-height: 2 for double spacing. */
  lineHeight: number;
  titlePage: boolean;
  front: Record<FrontPage, boolean>;
  /** True when the user wrote their own format. */
  custom: boolean;
};

const ALL_FRONT: Record<FrontPage, boolean> = Object.fromEntries(FRONT_PAGES.map((p) => [p, true])) as Record<FrontPage, boolean>;
const NO_FRONT: Record<FrontPage, boolean> = Object.fromEntries(FRONT_PAGES.map((p) => [p, false])) as Record<FrontPage, boolean>;

/** The house layout: US Letter, Times New Roman 12 pt, double spacing, full preliminary pages. */
export const STANDARD_FORMAT: DocumentFormat = {
  page: "Letter",
  margins: { top: 1, right: 1, bottom: 1, left: 1.25 },
  font: "times",
  sizePt: 12,
  lineHeight: 2,
  titlePage: true,
  front: ALL_FRONT,
  custom: false,
};

/** Long documents get the full preliminary pages; a summary gets a title page only; an answer gets neither. */
function shapeFor(kind: OutputKind): Pick<DocumentFormat, "titlePage" | "front"> {
  if (kind === "qa") return { titlePage: false, front: NO_FRONT };
  if (kind === "summary" || kind === "presentation") return { titlePage: true, front: NO_FRONT };
  return { titlePage: true, front: ALL_FRONT };
}

const PAGE_WORDS: [FrontPage | "title", RegExp][] = [
  ["title", /title\s*page|cover\s*page/],
  ["certification", /certification|certificate/],
  ["approval", /approval/],
  ["dedication", /dedication/],
  ["acknowledgements", /acknowledge?ments?/],
  ["abstract", /abstract/],
  ["contents", /(table\s+of\s+)?contents|toc\b/],
  ["tables", /list\s+of\s+tables/],
  ["figures", /list\s+of\s+figures/],
];

const NEGATION = /\b(?:no|without|exclude|excluding|omit|remove|skip|drop|don'?t\s+(?:include|add|need)|do\s+not\s+(?:include|add|need)|not\s+needed)\b/;

function inches(value: number, unit: string): number {
  return unit.startsWith("c") ? value / 2.54 : unit.startsWith("m") ? value / 25.4 : value;
}

const clampMargin = (n: number) => Math.min(2, Math.max(0.5, Math.round(n * 100) / 100));

/** Applies what the user's own format text states; anything unstated keeps the standard value. */
export function parseDocumentFormat(text: string, base: DocumentFormat): DocumentFormat {
  const t = text.toLowerCase();
  const out: DocumentFormat = { ...base, margins: { ...base.margins }, front: { ...base.front }, custom: true };

  if (/\ba4\b/.test(t)) out.page = "A4";
  else if (/\b(us\s+)?letter\b/.test(t)) out.page = "Letter";

  if (/\b(arial|helvetica|calibri|sans[-\s]?serif)\b/.test(t)) out.font = "arial";
  else if (/\btimes\b/.test(t)) out.font = "times";

  const size = t.match(/\b(1[0-4]|9)\s*(?:pt|point|-point)\b/) ?? t.match(/font\s*size\s*(?:of\s*)?(1[0-4]|9)\b/);
  if (size) out.sizePt = Number(size[1]);

  if (/\bsingle[-\s]*(?:line\s*)?spac|\b1(?:\.0)?\s*(?:line\s*)?spac|line\s*spacing\s*(?:of\s*)?1(?:\.0)?\b(?!\.\d)/.test(t)) out.lineHeight = 1.15;
  else if (/\b1\.15\b/.test(t)) out.lineHeight = 1.15;
  else if (/\b1\.5\b|one\s+and\s+(?:a\s+)?half/.test(t)) out.lineHeight = 1.5;
  else if (/\bdouble\b|\b2(?:\.0)?\s*(?:line\s*)?spac/.test(t)) out.lineHeight = 2;

  const sideBefore = (index: number) => /(top|right|bottom|left)\s*$/.test(t.slice(Math.max(0, index - 8), index));
  const all = [
    ...t.matchAll(/margins?\s*(?:of|:|=|are|is|should\s+be)?\s*(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?|"|cm|mm)/g),
    ...t.matchAll(/(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?|"|cm|mm)\s*margins?/g),
  ].find((m) => !sideBefore(m.index ?? 0) && !/^\s*(?:on\s+the\s+)?(top|right|bottom|left)/.test(t.slice((m.index ?? 0) + m[0].length)));
  if (all) {
    const m = clampMargin(inches(Number(all[1]), all[2]));
    out.margins = { top: m, right: m, bottom: m, left: m };
  }
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const one = t.match(new RegExp(`${side}\\s*(?:margin)?\\s*(?:of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(in(?:ch(?:es)?)?|"|cm|mm)`)) ??
      t.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(in(?:ch(?:es)?)?|"|cm|mm)\\s*(?:on\\s+the\\s+)?${side}`));
    if (one) out.margins[side] = clampMargin(inches(Number(one[1]), one[2]));
  }

  for (const clause of t.split(/[.;\n]|,(?=\s*(?:no|without|but)\b)/)) {
    if (!NEGATION.test(clause)) continue;
    for (const [page, re] of PAGE_WORDS) {
      if (!re.test(clause)) continue;
      if (page === "title") out.titlePage = false;
      else out.front[page] = false;
    }
  }
  if (/\bno\s+(?:preliminary|front)\s+(?:pages|matter)\b/.test(t)) out.front = { ...NO_FRONT };
  return out;
}

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

export type ChapterOpener = { number: number; label: string; title: string };

/** "Chapter 3: Training activities" → { label: "Chapter Three", title: "Training activities" }; otherwise null. */
export function chapterOpener(heading: string): ChapterOpener | null {
  const m = heading.trim().match(/^chapter\s+(\d{1,2})\s*(?:[:.\-\u2013\u2014]\s*(.*))?$/i);
  if (!m) return null;
  const number = Number(m[1]);
  return { number, label: `Chapter ${NUMBER_WORDS[number] ?? number}`, title: (m[2] ?? "").trim() };
}

/**
 * The layout for one document: the standard shaped by the work type, then the user's own format for the
 * project (`documentFormat`), then this document's own instructions (`instructions`), each replacing only
 * what it states.
 */
export function resolveFormat(kind: OutputKind, documentFormat?: string | null, instructions?: string | null): DocumentFormat {
  let format: DocumentFormat = { ...STANDARD_FORMAT, ...shapeFor(kind) };
  if (documentFormat?.trim()) format = parseDocumentFormat(documentFormat, format);
  if (instructions?.trim() && /\b(format|font|spacing|margin|a4|letter|page)\b/i.test(instructions)) format = parseDocumentFormat(instructions, format);
  if (kind === "qa") format = { ...format, titlePage: false, front: { ...NO_FRONT } };
  if (kind === "summary") format = { ...format, front: { ...NO_FRONT } };
  return format;
}
