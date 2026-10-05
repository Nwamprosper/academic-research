/**
 * Which sections are on which printed page of a PDF export. Built after the PDF is made from the text
 * of each page: every unit's heading is found in order, so body page N lists the units on it. Page N is
 * the printed Arabic number (preliminary pages are left out; a document without them starts at 1).
 * Client-safe and pure.
 */
import type { Unit } from "./outline";
import { normaliseText, textHash } from "./text";

export type PageMap = {
  v: 1;
  /** Hash of the display text exported; a different hash means the document changed since. */
  contentHash: string;
  createdAt: string;
  /** Unit ids on each body page: pages[0] is printed page 1. */
  pages: string[][];
  /** Unit titles when the map was made, to notice renamed or moved sections. */
  titles: Record<string, string>;
};

type Page = { lines: string[]; text: string };

const NUMBER_PREFIX_RE = /^(chapter( [a-z0-9]+)?)?( ?[0-9ivx]+)*$/;
const STOP_RE = /^(references|bibliography|works cited|appendix|appendices)$/;

function toPage(raw: string): Page {
  const lines = raw.split(/\n+/).map(normaliseText).filter(Boolean);
  return { lines, text: lines.join(" ") };
}

/** Line where a heading reading `anchor` starts (allowing a number before it, or a title wrapped onto two lines), or -1. */
function headingLine(page: Page, anchor: string): number {
  const fits = (line: string) => line === anchor || (line.endsWith(` ${anchor}`) && NUMBER_PREFIX_RE.test(line.slice(0, -anchor.length - 1)));
  for (let i = 0; i < page.lines.length; i++) {
    if (fits(page.lines[i])) return i;
    if (i + 1 < page.lines.length && fits(`${page.lines[i]} ${page.lines[i + 1]}`)) return i;
  }
  return -1;
}

function anchorOf(unit: Pick<Unit, "kind" | "title" | "partTitle">): string {
  return normaliseText(unit.kind === "section" ? unit.title : unit.partTitle);
}

/**
 * Builds the map from the text of every page of the PDF (`frontPages` preliminary pages first). A heading
 * that cannot be found starts where the previous one did, so its section is still listed on that page.
 */
export function buildPageMap(pageTexts: string[], frontPages: number, units: Unit[], content: string, now = new Date()): PageMap {
  const pages = pageTexts.slice(frontPages).map(toPage);
  const starts: { page: number; line: number }[] = [];
  let from = 0;
  units.forEach((unit, k) => {
    // The first unit of a part starts at the part's heading ("Chapter 2: Method"), not at its first section.
    const firstOfPart = k === 0 || units[k - 1].part !== unit.part;
    const anchors = [...new Set([firstOfPart ? normaliseText(unit.partTitle) : "", anchorOf(unit)].filter(Boolean))];
    let found: { page: number; line: number } | null = null;
    for (const anchor of anchors) {
      for (let p = from; p < pages.length && !found; p++) {
        const line = headingLine(pages[p], anchor);
        if (line >= 0) found = { page: p, line };
      }
    }
    for (const anchor of anchors) {
      for (let p = from; p < pages.length && !found; p++) {
        if (pages[p].text.includes(anchor)) found = { page: p, line: 0 };
      }
    }
    const start = found ?? starts[starts.length - 1] ?? { page: 0, line: 0 };
    starts.push(start);
    from = start.page;
  });
  // The reference list (or appendices) after the last unit ends it.
  const lastStart = starts[starts.length - 1] ?? { page: 0, line: -1 };
  let stop: { page: number; line: number } | null = null;
  for (let p = lastStart.page; p < pages.length && !stop; p++) {
    const line = pages[p].lines.findIndex((l, i) => (p > lastStart.page || i > lastStart.line) && STOP_RE.test(l));
    if (line >= 0) stop = { page: p, line };
  }

  // A heading opens its page when nothing but a running page number comes before it.
  const opensPage = (at: { page: number; line: number }) =>
    at.line === 0 || (at.line === 1 && /^[0-9ivx]+$/.test(pages[at.page]?.lines[0] ?? ""));
  const onPage: string[][] = pages.map(() => []);
  units.forEach((unit, k) => {
    const start = starts[k];
    const next = starts[k + 1] ?? stop ?? { page: pages.length - 1, line: Infinity };
    // The unit runs to the page where the next heading is, unless that heading opens its page.
    const last = Math.min(Math.max(next.page - (opensPage(next) && next.page > start.page ? 1 : 0), start.page), pages.length - 1);
    for (let p = start.page; p <= last; p++) onPage[p]?.push(unit.id);
  });
  return {
    v: 1,
    contentHash: textHash(content),
    createdAt: now.toISOString(),
    pages: onPage,
    titles: Object.fromEntries(units.map((u) => [u.id, u.title])),
  };
}

export function readPageMap(value: unknown): PageMap | null {
  const map = value as PageMap | null;
  return map && map.v === 1 && Array.isArray(map.pages) ? map : null;
}

/**
 * Units on printed page `page` that still exist with the same title, or null when the page is not in the
 * map (or nothing on it can be found any more).
 */
export function unitsOnPage(map: PageMap, page: number, units: Pick<Unit, "id" | "title">[]): string[] | null {
  const ids = map.pages[page - 1];
  if (!ids?.length) return null;
  const current = new Map(units.map((u) => [u.id, u.title]));
  const kept = ids.filter((id) => current.get(id) === map.titles[id]);
  return kept.length ? kept : null;
}

export function pageCount(map: PageMap): number {
  return map.pages.length;
}

/** Whether the document changed after the export the map belongs to. */
export function mapIsStale(map: PageMap, content: string): boolean {
  return map.contentHash !== textHash(content);
}
