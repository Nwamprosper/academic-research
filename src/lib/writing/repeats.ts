/**
 * Repetition check (plain code, no model call): a sentence that appears twice, or a four-word phrase used more
 * than three times, in prose (headings, tables, cite labels, figure tokens and in-text citations are ignored).
 * Only if something is flagged, `rewriteRepeats` makes one targeted rewrite of the flagged paragraphs.
 */
import { splitSentences } from "@/lib/rag/chunk";

/** `paragraphs` are indices into `text.split(/\n\s*\n/)`; the first use is left alone, so only later ones are listed. */
export type RepeatHit = { kind: "sentence" | "phrase"; text: string; paragraphs: number[] };

const MAX_PHRASE_USES = 3;
const PHRASE_WORDS = 4;

/** Paragraph text only, with cite labels, figure tokens and author-year citations removed. */
function paragraphsOf(text: string): { index: number; text: string }[] {
  return text
    .split(/\n\s*\n/)
    .map((raw, index) => ({
      index,
      text: raw
        .replace(/\[\[[^\]]*\]\]/g, "")
        .replace(/\[\s*[PF]\d+\b[^\]\n]{0,240}\]/g, "")
        .replace(/\([^()\n]{0,120}\b(?:19|20)\d{2}[a-z]?\)/g, "")
        .trim(),
    }))
    .filter((p) => p.text && !/^#{1,6}\s/.test(p.text) && !/^\|/.test(p.text) && !/^[-*_]{3,}$/.test(p.text) && !/^\$\$/.test(p.text));
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** A phrase made only of function words ("in the case of") is ordinary English, not repetition. */
const COMMON = new Set("a an and are as at be by for from has have in is it of on or that the their this to was were which with".split(" "));

export function findRepeats(text: string): RepeatHit[] {
  const paras = paragraphsOf(text);
  const hits: RepeatHit[] = [];

  const seen = new Map<string, number[]>();
  const originals = new Map<string, string>();
  for (const p of paras) {
    for (const sentence of splitSentences(p.text)) {
      const key = norm(sentence);
      if (key.split(" ").length < 5) continue;
      seen.set(key, [...(seen.get(key) ?? []), p.index]);
      originals.set(key, sentence.trim());
    }
  }
  for (const [key, where] of seen) if (where.length > 1) hits.push({ kind: "sentence", text: originals.get(key) ?? key, paragraphs: where.slice(1) });

  const counts = new Map<string, number[]>();
  for (const p of paras) {
    const words = norm(p.text).split(" ").filter(Boolean);
    for (let k = 0; k + PHRASE_WORDS <= words.length; k++) {
      const gram = words.slice(k, k + PHRASE_WORDS);
      if (gram.every((w) => COMMON.has(w))) continue;
      const phrase = gram.join(" ");
      counts.set(phrase, [...(counts.get(phrase) ?? []), p.index]);
    }
  }
  // Overlapping phrases belong to one repeated stretch: report the most used of each run only.
  const covered: string[] = [];
  const flagged = [...counts].filter(([, where]) => where.length > MAX_PHRASE_USES).sort((a, b) => b[1].length - a[1].length);
  for (const [phrase, where] of flagged) {
    if (covered.some((c) => c.includes(phrase) || phrase.includes(c))) continue;
    covered.push(phrase);
    hits.push({ kind: "phrase", text: phrase, paragraphs: where.slice(MAX_PHRASE_USES) });
  }
  return hits;
}

/** Indices of the paragraphs to rewrite: every later use of a repeat, at most six. */
export function flaggedParagraphs(hits: RepeatHit[], max = 6): number[] {
  return [...new Set(hits.flatMap((h) => h.paragraphs))].sort((a, b) => a - b).slice(0, max);
}

/** The request for rewriting only the flagged paragraphs; the answer comes back in order, split by a line of "---". */
export function rewriteRequest(paragraphs: string[], hits: RepeatHit[]): string {
  const repeated = hits.slice(0, 8).map((h) => `- ${h.kind}: "${h.text.slice(0, 160)}"`);
  return `These paragraphs repeat points, sentences or phrases that appear elsewhere in the document:\n${repeated.join("\n")}\n\nRewrite each paragraph below so that it says something new or is shorter, with different wording and a different opening, keeping every cite label exactly as written and every fact that is supported. Do not add facts or sources. Return only the rewritten paragraphs, in the same order, separated by a line containing only ---.\n\n${paragraphs.join("\n\n---\n\n")}`;
}

/**
 * Runs one targeted rewrite of the flagged paragraphs (`rewrite` makes the single model call) and puts the
 * results back in place. Returns the original text unless the answer has one paragraph per flagged paragraph.
 */
export async function rewriteRepeats(text: string, hits: RepeatHit[], rewrite: (request: string) => Promise<string>): Promise<string> {
  const indices = flaggedParagraphs(hits);
  if (!indices.length) return text;
  const blocks = text.split(/\n\s*\n/);
  const answer = (await rewrite(rewriteRequest(indices.map((i) => blocks[i]), hits))).trim().replace(/^```(?:markdown)?\s*\n|\n```\s*$/g, "");
  const parts = answer.split(/\n\s*---\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length !== indices.length) return text;
  indices.forEach((blockIndex, k) => {
    blocks[blockIndex] = parts[k];
  });
  return blocks.join("\n\n");
}

/** One line per paragraph (its first sentence, shortened), for telling the next part what has been said. */
export function pointsMade(text: string, max = 24): string[] {
  return paragraphsOf(text)
    .map((p) => splitSentences(p.text)[0]?.replace(/\s+/g, " ").trim() ?? "")
    .filter((s) => s.split(" ").length >= 5)
    .map((s) => (s.length > 140 ? `${s.slice(0, 137).trimEnd()}...` : s))
    .slice(0, max);
}

/** The block added to a request so a later part does not repeat earlier points. */
export function alreadyMadeBlock(points: string[]): string {
  if (!points.length) return "";
  return `\n\n<points_already_made>\n${points.map((p) => `- ${p}`).join("\n")}\n</points_already_made>\nDo not repeat any point, example or phrase listed in <points_already_made>; build on them instead.`;
}
