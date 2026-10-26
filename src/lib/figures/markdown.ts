/**
 * Figures in stored text. The writer places an uploaded image with `[[figure:<id>]]` on its own line and
 * refers to it with `[[figref:<id>]]`. Before rendering, `numberFigures` numbers the figures in order of
 * placement ("Figure 3.2" by chapter, or "Figure 4" in sequence), adds each caption line next to its image
 * (which the PDF and Word exports list under List of Figures) and turns references into the same label.
 * The text never holds a number or a caption, so replacing an image or editing a caption needs no rewrite.
 * Client-safe and pure.
 */

export const FIGURE_TOKEN_RE = /\[\[figure:([A-Za-z0-9_-]{1,40})\]\]/g;
export const FIGREF_TOKEN_RE = /\[\[figref:([A-Za-z0-9_-]{1,40})\]\]/g;
const PLACEMENT_LINE_RE = /^[ \t]*\[\[figure:([A-Za-z0-9_-]{1,40})\]\][ \t]*$/;
export const CHAPTER_RE = /^##\s+(?:Chapter\s+(\d+|[IVXLC]+)\b)?/i;

export type FigureView = {
  id: string;
  caption: string;
  credit: string | null;
  /** False when the image was removed: a placeholder is shown instead. */
  hasImage: boolean;
};

export type FigureNumbering = {
  numbering: "chapter-based" | "sequential";
  position: "above" | "below";
  /** Separator after the number, from the template's label style (":" in "Figure 3.1:"). */
  separator: string;
};

export const DEFAULT_FIGURE_NUMBERING: FigureNumbering = { numbering: "chapter-based", position: "below", separator: ":" };

/** The separator after caption numbers in a label style: "Table 4.1:" → ":", "Table 4.1." → ".", "Table 4.1" → "". */
export function captionSeparator(labelStyle: string): string {
  return labelStyle.match(/\d+(?:\.\d+)*\s*([:.\-\u2013\u2014])\s*$/)?.[1] ?? "";
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

export function chapterNumber(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  let total = 0;
  const chars = value.toUpperCase().split("");
  chars.forEach((c, i) => {
    const v = ROMAN[c] ?? 0;
    total += v < (ROMAN[chars[i + 1]] ?? 0) ? -v : v;
  });
  return total;
}

/** The caption line printed with a figure: "Figure 3.2: Caption. Source: credit." */
export function captionLine(label: string, figure: FigureView, separator: string): string {
  const caption = figure.caption.trim().replace(/\s+/g, " ").replace(/[.]$/, "");
  const credit = figure.credit?.trim().replace(/\s+/g, " ").replace(/[.]$/, "");
  return `${label}${separator} ${caption || "Untitled figure"}.${credit ? ` Source: ${credit}.` : ""}`;
}

/** Labels ("Figure 3.2") for every placed figure, in order of placement. Unknown ids are skipped. */
export function figureLabels(markdown: string, figures: Map<string, FigureView>, numbering: FigureNumbering["numbering"]): Map<string, string> {
  const labels = new Map<string, string>();
  let chapter = 0;
  let chapters = 0;
  let inChapter = 0;
  let sequence = 0;
  for (const line of markdown.split("\n")) {
    const heading = line.match(CHAPTER_RE);
    if (heading && line.startsWith("## ")) {
      chapters += 1;
      chapter = heading[1] ? chapterNumber(heading[1]) : chapters;
      inChapter = 0;
      continue;
    }
    const placed = line.match(PLACEMENT_LINE_RE);
    if (!placed || labels.has(placed[1]) || !figures.has(placed[1])) continue;
    sequence += 1;
    inChapter += 1;
    labels.set(placed[1], numbering === "chapter-based" && chapter > 0 ? `Figure ${chapter}.${inChapter}` : `Figure ${sequence}`);
  }
  return labels;
}

/**
 * Numbers the figures and adds their caption lines. A figure placed twice keeps its first place; tokens
 * for figures that no longer exist are removed, and references to them read "the figure".
 */
export function numberFigures(
  markdown: string,
  figures: Map<string, FigureView>,
  options: FigureNumbering = DEFAULT_FIGURE_NUMBERING,
  /** Labels from the whole document, when `markdown` is only part of it (one chapter on screen). */
  labels: Map<string, string> = figureLabels(markdown, figures, options.numbering),
): string {
  if (!markdown.includes("[[fig")) return markdown;
  const placed = new Set<string>();
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    const match = line.match(PLACEMENT_LINE_RE);
    if (!match) {
      out.push(line);
      continue;
    }
    const id = match[1];
    const figure = figures.get(id);
    const label = labels.get(id);
    if (!figure || !label || placed.has(id)) continue;
    placed.add(id);
    const caption = captionLine(label, figure, options.separator);
    const block = options.position === "above" ? [caption, "", `[[figure:${id}]]`] : [`[[figure:${id}]]`, "", caption];
    out.push("", ...block, "");
  }
  return out
    .join("\n")
    .replace(FIGREF_TOKEN_RE, (_m, id: string) => labels.get(id) ?? "the figure")
    .replace(FIGURE_TOKEN_RE, (m, id: string) => (placed.has(id) ? m : ""))
    .replace(/\n{3,}/g, "\n\n");
}

/** Figure ids placed in the text, in order. */
export function placedFigureIds(markdown: string): string[] {
  const ids: string[] = [];
  for (const line of markdown.split("\n")) {
    const id = line.match(PLACEMENT_LINE_RE)?.[1];
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
