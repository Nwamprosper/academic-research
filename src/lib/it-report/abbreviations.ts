/**
 * Abbreviations the report itself defines, for its List of Abbreviations. Pure, no AI: only a definition
 * written in the text, "Students Industrial Work Experience Scheme (SIWES)", counts, and only when the
 * letters are the initials of the words before it. Nothing is guessed or added.
 */
const CONNECTORS = new Set(["of", "and", "for", "the", "in", "on", "to", "a", "an", "at", "by", "&"]);
const DEFINITION_RE = /((?:[A-Za-z][A-Za-z'&-]*\s+){1,12})\(([A-Z][A-Za-z]{1,9}|[A-Z0-9]{2,10})\)/g;

export type Abbreviation = { short: string; full: string };

export function abbreviationsOf(markdown: string): Abbreviation[] {
  const found = new Map<string, string>();
  for (const match of markdown.matchAll(DEFINITION_RE)) {
    const short = match[2];
    const letters = short.replace(/[^A-Za-z]/g, "").toUpperCase();
    if (letters.length < 2 || found.has(short)) continue;
    const words = match[1].trim().split(/\s+/);
    // Walk back from the bracket, matching one initial per word and skipping connecting words.
    let at = words.length - 1;
    let need = letters.length - 1;
    while (at >= 0 && need >= 0) {
      const word = words[at];
      if (CONNECTORS.has(word.toLowerCase()) && word.toUpperCase()[0] !== letters[need]) {
        at--;
        continue;
      }
      if (word[0].toUpperCase() !== letters[need]) break;
      need--;
      at--;
    }
    if (need >= 0) continue;
    // The full name starts at the first matched word, which must be capitalised in running text.
    const full = words.slice(at + 1).join(" ");
    if (!/^[A-Z]/.test(full)) continue;
    found.set(short, full);
  }
  return [...found].map(([short, full]) => ({ short, full })).sort((a, b) => a.short.localeCompare(b.short));
}
