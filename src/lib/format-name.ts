const LETTER = /\p{L}/u;

/** Lowercase surname particles kept as typed when the rest of the name is deliberately cased. */
const PARTICLES = new Set(["van", "von", "der", "den", "de", "del", "della", "di", "da", "dos", "das", "du", "la", "le", "bin", "binti", "al", "el", "ibn", "ter", "ten"]);

function capitaliseWord(word: string): string {
  let out = "";
  let atStart = true;
  for (const ch of word.toLowerCase()) {
    if (atStart && LETTER.test(ch)) {
      out += ch.toUpperCase();
      atStart = false;
    } else {
      out += ch;
      if (ch === "-" || ch === "'" || ch === "’") atStart = true;
    }
  }
  return out;
}

const isSingleCase = (s: string) => s === s.toLowerCase() || s === s.toUpperCase();

/**
 * Tidies a person's name for storage and display: trims and collapses spaces, and title-cases words typed
 * entirely in lower or upper case (capitalising after hyphens and apostrophes). Deliberate mixed casing
 * ("McDonald", "DeShawn") is kept, as are lowercase particles ("van der Berg") in an otherwise cased name.
 */
export function formatName(name: string | null | undefined): string {
  const clean = (name ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
  if (!clean) return clean;
  const words = clean.split(" ");
  if (isSingleCase(clean)) return words.map(capitaliseWord).join(" ");
  return words
    .map((word) => {
      if (!isSingleCase(word)) return word;
      if (word === word.toLowerCase() && PARTICLES.has(word)) return word;
      return capitaliseWord(word);
    })
    .join(" ");
}
