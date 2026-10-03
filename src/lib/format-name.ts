const LETTER = /\p{L}/u;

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

/**
 * Tidies a person's name for storage and display: trims and collapses spaces, and title-cases input
 * typed entirely in lower or upper case (capitalising after hyphens and apostrophes). Deliberate mixed casing ("McDonald", "van der Berg") is kept.
 */
export function formatName(name: string | null | undefined): string {
  const clean = (name ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
  const isAllLower = clean === clean.toLowerCase();
  const isAllUpper = clean === clean.toUpperCase();
  if (!clean || (!isAllLower && !isAllUpper)) return clean;
  return clean.split(" ").map(capitaliseWord).join(" ");
}
