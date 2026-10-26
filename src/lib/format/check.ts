/**
 * The format checker: plain code, no model. It reads a finished document's text and reports, per check, a tick
 * or a cross with a short label for the pre-export checklist. Deterministic problems have a code fix
 * (`applyCodeFixes`); content problems (an abstract of the wrong length) are regenerated once by the writer.
 * Pure and client-safe.
 */
import { placeholdersIn } from "@/lib/full-document/assemble";
import { CITE_TOKEN_RE, parseCiteToken } from "@/lib/generation/types";
import type { AbstractRules, FormatRules } from "@/lib/schools/profile";
import { scanBanned } from "@/lib/writing/banned";

export type CheckItem = {
  id: string;
  /** What the checklist shows, e.g. "Abstract 276 words" or "Abstract 212 words (250 to 300 expected)". */
  label: string;
  ok: boolean;
  /** How a failure is put right: by code, by regenerating that section, or by the student. */
  fix: "code" | "section" | "student";
};

export type CheckInput = {
  /** Chapter text as stored (cite tokens and table markers still in place). */
  body: string;
  abstract?: string | null;
  /** Source keys the reference list prints. */
  listedKeys: string[];
  rules?: FormatRules;
  abstractRules?: AbstractRules;
};

export const wordCount = (text: string) => (text.match(/\S+/g) ?? []).length;

type Heading = { level: number; text: string };

export function headingsOf(markdown: string): Heading[] {
  return markdown
    .split("\n")
    .map((line) => line.match(/^(#{1,6})[ \t]+(.+?)\s*$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ level: m[1].length, text: m[2] }));
}

const DECIMAL_HEADING_RE = /^\d+(?:\.\d+)+\.?\s+\S/;

/** Cited source keys in the text, in order of first citation. */
export function citedKeysOf(body: string): string[] {
  const seen: string[] = [];
  for (const m of body.matchAll(CITE_TOKEN_RE)) for (const r of parseCiteToken(m[1]).refs) if (!seen.includes(r.paperId)) seen.push(r.paperId);
  return seen;
}

const TABLE_ROW_RE = /^\s*\|/;
const CAPTION_RE = /^\s*(?:\{\{table:[A-Za-z0-9_-]{1,40}\}\}|Table\s+\d+(?:\.\d+)*\s*[:.\-–—])/;

/** Tables of the text with whether a caption line sits just before them. */
export function tablesOf(markdown: string): { captioned: boolean; caption: string | null }[] {
  const lines = markdown.split("\n");
  const out: { captioned: boolean; caption: string | null }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!TABLE_ROW_RE.test(lines[i]) || (i > 0 && TABLE_ROW_RE.test(lines[i - 1]))) continue;
    let j = i - 1;
    while (j >= 0 && !lines[j].trim()) j--;
    const caption = j >= 0 && CAPTION_RE.test(lines[j]) ? lines[j].trim() : null;
    out.push({ captioned: caption !== null, caption });
  }
  return out;
}

/** Whether a caption's table is mentioned in the text outside its caption line. */
function mentioned(caption: string, markdown: string): boolean {
  const marker = caption.match(/^\{\{table:([A-Za-z0-9_-]+)\}\}/)?.[1];
  const other = markdown.split("\n").filter((l) => l.trim() !== caption);
  if (marker) return other.some((l) => l.includes(`{{table:${marker}}}`));
  const label = caption.match(/^\s*(Table\s+\d+(?:\.\d+)*)/)?.[1];
  return label ? other.some((l) => l.includes(label)) : false;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function runChecks(input: CheckInput): CheckItem[] {
  const items: CheckItem[] = [];
  const { body, rules = {}, abstractRules } = input;

  if (input.abstract != null && abstractRules) {
    const words = wordCount(input.abstract);
    const paragraphs = input.abstract.split(/\n\s*\n/).filter((p) => p.trim()).length;
    const [min, max] = abstractRules.words;
    const lengthOk = words >= min && words <= max;
    items.push({ id: "abstract-length", label: lengthOk ? `Abstract ${words} words` : `Abstract ${words} words (${min} to ${max} expected)`, ok: lengthOk, fix: "section" });
    items.push({ id: "abstract-paragraph", label: paragraphs <= 1 ? "Abstract is one paragraph" : `Abstract has ${paragraphs} paragraphs (one expected)`, ok: paragraphs <= 1, fix: "code" });
  }

  const headings = headingsOf(body);
  const jump = headings.find((h, i) => i > 0 && h.level > headings[i - 1].level + 1);
  items.push({ id: "heading-levels", label: jump ? `Heading levels skip a level at "${jump.text}"` : "Heading levels in order", ok: !jump, fix: "section" });

  if (rules.noDecimalHeadings) {
    const typed = headings.filter((h) => DECIMAL_HEADING_RE.test(h.text)).length;
    items.push({ id: "no-decimal", label: typed ? `${plural(typed, "heading", "headings")} with decimal numbers` : "No decimal heading numbers", ok: !typed, fix: "code" });
  }

  if (rules.sectionOrder?.length) {
    const titles = headings.filter((h) => h.level <= 2).map((h) => h.text.toLowerCase().replace(/^(?:chapter\s+\w+[:.\s]+|\d+[.)]?\s+)/, "").trim());
    let at = -1;
    let missing: string | null = null;
    for (const want of rules.sectionOrder) {
      const found = titles.findIndex((t, i) => i > at && t.includes(want.toLowerCase()));
      if (found < 0) {
        missing = want;
        break;
      }
      at = found;
    }
    items.push({ id: "section-order", label: missing ? `Section "${missing}" missing or out of order` : "Sections in the required order", ok: !missing, fix: "student" });
  }

  const tables = tablesOf(body);
  const uncaptioned = tables.filter((t) => !t.captioned).length;
  const unmentioned = tables.filter((t) => t.caption && !mentioned(t.caption, body)).length;
  items.push({
    id: "tables",
    label: !tables.length ? "No tables" : uncaptioned ? `${plural(uncaptioned, "table", "tables")} without a caption` : "All tables captioned",
    ok: !uncaptioned,
    fix: "section",
  });
  if (tables.length) {
    items.push({ id: "tables-mentioned", label: unmentioned ? `${plural(unmentioned, "table", "tables")} not mentioned in the text` : "All tables mentioned in the text", ok: !unmentioned, fix: "section" });
  }

  const cited = citedKeysOf(body);
  const listed = [...new Set(input.listedKeys)];
  const mismatched = cited.filter((k) => !listed.includes(k)).length + listed.filter((k) => !cited.includes(k)).length;
  items.push({
    id: "references",
    label: mismatched ? `${cited.length} cited, ${listed.length} listed (${mismatched} do not match)` : `${cited.length} cited, ${listed.length} listed`,
    ok: !mismatched,
    fix: "code",
  });

  const placeholders = placeholdersIn(body).length;
  items.push({ id: "placeholders", label: placeholders ? `${plural(placeholders, "placeholder", "placeholders")} to fill in` : "No placeholders", ok: !placeholders, fix: "student" });

  const banned = scanBanned(body).length;
  items.push({ id: "wording", label: banned ? `${plural(banned, "phrase", "phrases")} to reword` : "No flagged phrases", ok: !banned, fix: "section" });

  return items;
}

/** Deterministic fix: typed decimal numbers removed from headings where the school forbids them. */
export function applyCodeFixes(body: string, rules: FormatRules = {}): string {
  if (!rules.noDecimalHeadings) return body;
  return body.replace(/^(#{1,6}[ \t]+)\d+(?:\.\d+)+\.?[ \t]+(?=\S)/gm, "$1");
}

/** An abstract made one paragraph. */
export function oneParagraph(text: string): string {
  return text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
}
