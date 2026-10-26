/**
 * Tables in stored text. The writer captions a table with a marker on its own line just before it,
 * `{{table:growth}} Growth of enrolment, 2015 to 2020`, and refers to it anywhere with `{{table:growth}}`.
 * Before rendering, `numberTables` numbers the tables in order of caption ("Table 3.2" by chapter, or
 * "Table 4" in sequence), writes each caption in the template's label style and turns every marker into the
 * same label. The writer never types a number, so the numbers and the in-text mentions always agree.
 * Text without markers is returned unchanged (older documents keep their own numbers). Pure, client-safe.
 */
import { chapterNumber, CHAPTER_RE, type FigureNumbering } from "./markdown";

export const TABLE_MARKER_RE = /\{\{table:([A-Za-z0-9_-]{1,40})\}\}/g;
const CAPTION_LINE_RE = /^[ \t]*\{\{table:([A-Za-z0-9_-]{1,40})\}\}[ \t]*[:.\-–—]?[ \t]*(\S.*)$/;

export type TableNumbering = Pick<FigureNumbering, "numbering" | "separator">;

/** Labels ("Table 3.2") of every captioned table, in order of caption. A second caption for an id is ignored. */
export function tableLabels(markdown: string, numbering: TableNumbering["numbering"]): Map<string, string> {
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
    const caption = line.match(CAPTION_LINE_RE);
    if (!caption || labels.has(caption[1])) continue;
    sequence += 1;
    inChapter += 1;
    labels.set(caption[1], numbering === "chapter-based" && chapter > 0 ? `Table ${chapter}.${inChapter}` : `Table ${sequence}`);
  }
  return labels;
}

/** Table ids mentioned in the text that no caption defines. */
export function undefinedTableIds(markdown: string): string[] {
  const defined = new Set<string>();
  for (const line of markdown.split("\n")) {
    const id = line.match(CAPTION_LINE_RE)?.[1];
    if (id) defined.add(id);
  }
  return [...new Set([...markdown.matchAll(TABLE_MARKER_RE)].map((m) => m[1]))].filter((id) => !defined.has(id));
}

/** Numbers the captioned tables and the mentions of them; `labels` come from the whole document when `markdown` is part of it. */
export function numberTables(markdown: string, options: TableNumbering, labels: Map<string, string> = tableLabels(markdown, options.numbering)): string {
  if (!markdown.includes("{{table:")) return markdown;
  const out = markdown.split("\n").map((line) => {
    const caption = line.match(CAPTION_LINE_RE);
    const label = caption ? labels.get(caption[1]) : undefined;
    if (!caption || !label) return line;
    return `${label}${options.separator} ${caption[2].trim().replace(/[.]$/, "")}.`;
  });
  return out.join("\n").replace(TABLE_MARKER_RE, (_m, id: string) => labels.get(id) ?? "the table");
}
