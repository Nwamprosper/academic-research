/**
 * The reference list at the end of a chapter the student uploaded: taken out of the chapter text before
 * fitting (the document has one reference list) and turned into reference entries exactly as the student
 * wrote them, so the works their chapter cites reach the document's references. Pure and client-safe.
 */
import type { StoredReference } from "@/lib/generation/types";

const HEADING_RE = /^\s*(?:#{1,6}\s*)?(?:\d+(?:\.\d+)*\.?\s+)?\**\s*(references|reference list|list of references|bibliography|works cited|literature cited)\s*\**\s*:?\s*$/i;
/** Text after the list that is not part of it (appendices, another chapter, a Markdown heading). */
const STOP_RE = /^\s*(?:#{1,6}\s+\S|appendix\b|appendices\b|chapter\s+\w+\b)/i;
/** A line that starts a new entry: "[3]", "3.", "Okafor, C." or "World Health Organization (2020)". */
const START_RE = /^(?:\[\d+\]|\d+[.)]\s|\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’.-]*)*,|\p{Lu}[^.\n]{0,80}\((?:\d{4}|n\.d\.))/u;
const YEAR_RE = /\((\d{4}[a-z]?|n\.d\.)\)|\b((?:1[89]|20)\d{2}[a-z]?)\b/;
const MAX_ENTRIES = 200;
const MAX_ENTRY_CHARS = 600;

export const OWN_REF_PREFIX = "own:";

export function isOwnRef(key: string): boolean {
  return key.startsWith(OWN_REF_PREFIX);
}

const clean = (line: string) =>
  line
    .replace(/^\s*(?:[-*\u2022]\s+|\[\d+\]\s*|\d+[.)]\s+)/, "")
    .replace(/\s+/g, " ")
    .trim();

function entriesOf(lines: string[]): string[] {
  const blocks = lines.join("\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  let raw: string[];
  if (blocks.length >= 2) {
    raw = blocks.map((b) => b.split("\n").map(clean).join(" "));
  } else {
    raw = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      const text = clean(line);
      if (!raw.length || START_RE.test(line.trim().replace(/^\s*[-*\u2022]\s+/, ""))) raw.push(text);
      else raw[raw.length - 1] = `${raw[raw.length - 1]} ${text}`;
    }
  }
  return raw.filter((e) => e.length >= 15 && YEAR_RE.test(e)).map((e) => e.slice(0, MAX_ENTRY_CHARS)).slice(0, MAX_ENTRIES);
}

/**
 * Splits a chapter into its body and the entries of its own reference list (the last "References" /
 * "Bibliography" heading followed by at least one entry). Anything after the list, such as an
 * appendix, stays in the body. Without such a list the text is returned unchanged.
 */
export function splitOwnReferences(text: string): { body: string; entries: string[] } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let at = lines.length - 1; at >= 0; at--) {
    if (!HEADING_RE.test(lines[at])) continue;
    let end = at + 1;
    while (end < lines.length && !STOP_RE.test(lines[end])) end++;
    const entries = entriesOf(lines.slice(at + 1, end));
    if (!entries.length) continue;
    const body = [...lines.slice(0, at), ...lines.slice(end)].join("\n").trim();
    return { body, entries };
  }
  return { body: text.trim(), entries: [] };
}

/** FNV-1a: one stable key per entry, so the same work cited in two chapters is listed once. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function inTextOf(entry: string): string {
  const year = entry.match(YEAR_RE);
  const comma = entry.indexOf(",");
  const paren = entry.indexOf("(");
  const cut = [comma, paren].filter((i) => i > 0).sort((a, b) => a - b)[0] ?? Math.min(entry.length, 40);
  const author = entry.slice(0, Math.min(cut, 60)).replace(/[.\s]+$/, "").trim();
  const when = year?.[1] ?? year?.[2];
  return when ? `${author}, ${when}` : author;
}

/** Reference entries for the student's own list, cited, in the student's wording. */
export function ownReferenceEntries(entries: string[]): StoredReference[] {
  return entries.map((text) => {
    const doi = text.match(/\b10\.\d{4,9}\/[^\s"<>]+/i)?.[0].replace(/[.,;)\]]+$/, "") ?? null;
    const url = text.match(/https?:\/\/[^\s"<>]+/i)?.[0].replace(/[.,;)\]]+$/, "") ?? null;
    return { paperId: `${OWN_REF_PREFIX}${hash(text)}`, inText: inTextOf(text), text, title: text.slice(0, 200), doi, url, basis: "own", cited: true };
  });
}
