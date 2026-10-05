/**
 * The sections of a document a correction can rewrite. A document is "## " parts (chapters, or the
 * headings of an unchaptered paper) with "### " sections inside; the unit of a correction is one section,
 * the opening text of a part before its first section, or a whole part that has no sections. The raw text
 * (source labels) and the display text (cite tokens) share their headings, so ids match across both.
 * Client-safe and pure.
 */

export type UnitKind = "section" | "intro" | "part";

export type Unit = {
  /** "p2.3": part 2, section 3; "p2.0": part 2's opening text; "p2": the whole of part 2. */
  id: string;
  kind: UnitKind;
  /** 1-based position among the document's "## " headings. */
  part: number;
  /** 0 for an opening or a whole part, else 1-based position among the part's sections. */
  section: number;
  partTitle: string;
  /** Chapter number when the part heading is "Chapter N: Title". */
  chapter: number | null;
  /** Section title; the part title for an opening or a whole part. */
  title: string;
  /** The heading line exactly as written ("### …", "## …"), or null for an opening. */
  heading: string | null;
  start: number;
  end: number;
  /** The unit as written, without trailing blank lines. */
  text: string;
  /** The student's own chapter (a fitted upload): never rewritten. */
  locked: boolean;
};

const PART_RE = /^##[ \t]+(.+?)[ \t]*$/gm;
const SECTION_RE = /^###[ \t]+(.+?)[ \t]*$/gm;
const CHAPTER_RE = /^chapter[ \t]+(\d+)[ \t]*[:.\u2013\u2014-][ \t]*(.+)$/i;
const BACK_MATTER_RE = /^(references|bibliography|works cited|appendix|appendices)\b/i;

function normalise(markdown: string) {
  return markdown.replace(/\r\n?/g, "\n");
}

/** The correctable units of a document, in order. References and appendices are left out. */
export function outlineUnits(markdown: string, options: { ownChapters?: string[] } = {}): Unit[] {
  const text = normalise(markdown);
  const own = new Set(options.ownChapters ?? []);
  const parts = [...text.matchAll(PART_RE)];
  const units: Unit[] = [];
  parts.forEach((match, i) => {
    const part = i + 1;
    const headingText = match[1].trim();
    if (BACK_MATTER_RE.test(headingText)) return;
    const chapterMatch = headingText.match(CHAPTER_RE);
    const chapter = chapterMatch ? Number(chapterMatch[1]) : null;
    const partTitle = chapterMatch ? chapterMatch[2].trim() : headingText;
    const locked = chapter != null && own.has(`chapter-${chapter}`);
    const start = match.index!;
    const end = i + 1 < parts.length ? parts[i + 1].index! : text.length;
    const headingEnd = start + match[0].length;
    const body = text.slice(headingEnd, end);
    const sections = [...body.matchAll(SECTION_RE)];
    const base = { part, partTitle, chapter, locked };
    const unit = (u: Omit<Unit, keyof typeof base | "text">): Unit => ({ ...base, ...u, text: text.slice(u.start, u.end).replace(/\s+$/, "") });

    if (!sections.length) {
      units.push(unit({ id: `p${part}`, kind: "part", section: 0, title: partTitle, heading: match[0].trim(), start, end }));
      return;
    }
    const firstSection = headingEnd + sections[0].index!;
    const opening = text.slice(headingEnd, firstSection);
    if (opening.trim()) {
      const openingStart = headingEnd + (opening.length - opening.replace(/^\s+/, "").length);
      units.push(unit({ id: `p${part}.0`, kind: "intro", section: 0, title: partTitle, heading: null, start: openingStart, end: firstSection }));
    }
    sections.forEach((s, j) => {
      const sStart = headingEnd + s.index!;
      const sEnd = j + 1 < sections.length ? headingEnd + sections[j + 1].index! : end;
      units.push(unit({ id: `p${part}.${j + 1}`, kind: "section", section: j + 1, title: s[1].trim(), heading: s[0].trim(), start: sStart, end: sEnd }));
    });
  });
  return units;
}

export function findUnit(markdown: string, id: string): Unit | null {
  return outlineUnits(markdown).find((u) => u.id === id) ?? null;
}

/** Replaces unit `id` with `replacement`; everything else stays exactly as it was. Null when the unit is missing. */
export function replaceUnit(markdown: string, id: string, replacement: string): string | null {
  const text = normalise(markdown);
  const unit = outlineUnits(text).find((u) => u.id === id);
  if (!unit) return null;
  const before = text.slice(0, unit.start);
  const after = text.slice(unit.end);
  const gap = text.slice(unit.start, unit.end).match(/\s*$/)?.[0] ?? "";
  return `${before}${replacement.trim()}${after ? gap || "\n\n" : ""}${after}`;
}

/**
 * Keeps a rewritten unit in its place: a section keeps its "### " heading, a whole part its "## "
 * heading, an opening gets none; any other heading at those levels becomes a "#### " sub-heading, so the
 * document's sections (and every other unit's id) stay the same.
 */
export function normaliseRewrittenUnit(unit: Pick<Unit, "kind" | "heading">, rewritten: string): string {
  const lines = normalise(rewritten).trim().split("\n");
  while (lines.length && /^#{2,3}[ \t]/.test(lines[0])) lines.shift();
  const body = lines
    .map((line) => line.replace(/^#{2,3}([ \t])/, "####$1"))
    .join("\n")
    .trim();
  return unit.heading ? `${unit.heading}\n\n${body}` : body;
}

/** "Chapter 2, section 2.3: Theoretical framework", "Chapter 2: opening", "Introduction". */
export function unitLabel(unit: Pick<Unit, "kind" | "chapter" | "section" | "partTitle" | "title" | "part">): string {
  const where = unit.chapter != null ? `Chapter ${unit.chapter}` : unit.partTitle;
  if (unit.kind === "part") return unit.chapter != null ? `Chapter ${unit.chapter}: ${unit.partTitle}` : unit.partTitle;
  if (unit.kind === "intro") return `${where}: opening`;
  return unit.chapter != null ? `${where}, section ${unit.chapter}.${unit.section}: ${unit.title}` : `${where}: ${unit.title}`;
}
