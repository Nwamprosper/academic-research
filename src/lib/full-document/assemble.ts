/**
 * Putting a full document together: the chapters in order, one reference list merged from every
 * segment (the same source numbering throughout, so entries merge by source), the checks that need no
 * model (chapter numbering, placeholders left for the student), and the outlines the abstract is written
 * from. Pure and client-safe.
 */
import { CITE_TOKEN_RE, parseCiteToken, type StoredReference } from "@/lib/generation/types";

/** One entry per source; an entry is cited when any segment cited it. First-seen order is kept. */
export function mergeReferences(lists: (StoredReference[] | null | undefined)[]): StoredReference[] {
  const byKey = new Map<string, StoredReference>();
  for (const list of lists) {
    for (const entry of list ?? []) {
      const seen = byKey.get(entry.paperId);
      if (!seen) byKey.set(entry.paperId, { ...entry });
      else if (entry.cited && !seen.cited) byKey.set(entry.paperId, { ...seen, cited: true });
    }
  }
  return [...byKey.values()];
}

/** Keys of cited sources in order of first citation in display content. */
export function citationOrder(content: string): string[] {
  const seen: string[] = [];
  for (const m of content.matchAll(CITE_TOKEN_RE)) {
    for (const ref of parseCiteToken(m[1]).refs) if (!seen.includes(ref.paperId)) seen.push(ref.paperId);
  }
  return seen;
}

/**
 * Cited entries first, in the template's order (alphabetical by reference text, or order of first
 * citation), then the sources that were offered but not cited, alphabetically.
 */
export function sortReferences(entries: StoredReference[], order: "alphabetical" | "order-of-appearance", content: string): StoredReference[] {
  const alpha = (a: StoredReference, b: StoredReference) => (a.text || a.title).localeCompare(b.text || b.title, "en-GB", { sensitivity: "base" });
  const cited = entries.filter((e) => e.cited);
  const rest = entries.filter((e) => !e.cited).sort(alpha);
  if (order === "alphabetical") return [...cited.sort(alpha), ...rest];
  const position = new Map(citationOrder(content).map((key, i) => [key, i]));
  return [...cited.sort((a, b) => (position.get(a.paperId) ?? 1e9) - (position.get(b.paperId) ?? 1e9)), ...rest];
}

/** Chapters joined in order. */
export function joinSegments(parts: (string | null | undefined)[]): string {
  return parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join("\n\n");
}

const CHAPTER_HEADING_RE = /^##[ \t]+Chapter[ \t]+(\d+)[ \t]*[:.\u2013\u2014-]/gim;

/** Chapter headings numbered 1, 2, 3 … in order (always true for an unchaptered paper). */
export function numberingOk(markdown: string, chaptered: boolean): boolean {
  if (!chaptered) return true;
  const numbers = [...markdown.matchAll(CHAPTER_HEADING_RE)].map((m) => Number(m[1]));
  return numbers.length > 0 && numbers.every((n, i) => n === i + 1);
}

const PLACEHOLDER_RE = /\[(?!\[)(?![PF]\d+:c)([^\[\]\n]{3,120})\](?!\])/g;

/** Bracketed placeholders left for the student to fill in (source labels and cite tokens excluded), unique, in order. */
export function placeholdersIn(markdown: string): string[] {
  const text = markdown.replace(CITE_TOKEN_RE, "").replace(/\[\[[^\]]*\]\]/g, "");
  const out: string[] = [];
  for (const m of text.matchAll(PLACEHOLDER_RE)) {
    const value = `[${m[1].trim()}]`;
    if (/^\d+$/.test(m[1].trim())) continue;
    if (!out.includes(value)) out.push(value);
  }
  return out;
}

/** A chapter's headings and the opening of each section, for the abstract and the consistency check. */
export function outlineOf(markdown: string, perSection = 400): string {
  const lines = markdown.replace(CITE_TOKEN_RE, "").replace(/\[[PF]\d+:c[^\]]*\]/g, "").split("\n");
  const out: string[] = [];
  let budget = 0;
  for (const line of lines) {
    if (/^#{2,4}\s/.test(line)) {
      out.push(line.trim());
      budget = perSection;
      continue;
    }
    const text = line.trim();
    if (!text || budget <= 0) continue;
    const piece = text.length > budget ? `${text.slice(0, budget)}…` : text;
    out.push(piece);
    budget -= piece.length;
  }
  return out.join("\n");
}

/** Plain paragraphs of a stored prelims/abstract text (blank-line separated, trimmed). */
export function paragraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
