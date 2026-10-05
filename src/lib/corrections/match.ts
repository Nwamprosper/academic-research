/**
 * Finding the section a piece of text comes from (text pasted from the document, or the printed text read
 * from a photo of a marked page), by overlapping runs of three words. Client-safe and pure.
 */
import type { Unit } from "./outline";
import { normaliseText, plainText } from "./text";

export type TextMatch = { id: string; score: number };

/** Below this share of the text's word runs a section is not counted as a match. */
export const MIN_MATCH_SCORE = 0.25;
/** A second section counts only when it holds at least this share of the best one's runs (a page across two sections). */
const SECOND_SHARE = 0.4;
const MIN_WORDS = 4;

function shingles(text: string, size: number): Set<string> {
  const words = normaliseText(plainText(text)).split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) out.add(words.slice(i, i + size).join(" "));
  return out;
}

/**
 * Sections holding the text, best first (at most two). Empty when the text is too short or nothing
 * matches well enough; locked units (the student's own chapters) are never returned.
 */
export function matchText(units: Pick<Unit, "id" | "text" | "locked">[], query: string): TextMatch[] {
  const words = normaliseText(plainText(query)).split(" ").filter(Boolean);
  if (words.length < MIN_WORDS) return [];
  const size = words.length < 12 ? 2 : 3;
  const wanted = shingles(query, size);
  if (!wanted.size) return [];
  const scored = units
    .filter((u) => !u.locked)
    .map((u) => {
      const own = shingles(u.text, size);
      let hits = 0;
      for (const s of wanted) if (own.has(s)) hits++;
      return { id: u.id, score: hits / wanted.size };
    })
    .filter((m) => m.score >= MIN_MATCH_SCORE)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return [];
  const [best, second] = scored;
  return second && second.score >= best.score * SECOND_SHARE ? [best, second] : [best];
}
