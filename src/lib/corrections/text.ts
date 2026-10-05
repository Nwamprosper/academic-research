/** Text helpers shared by the page map and the matching of pasted or photographed text. Client-safe. */

/** Lower case, accents and punctuation removed, single spaces: "2.3 Theoretical Framework" → "2 3 theoretical framework". */
export function normaliseText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Source labels ("[P2:c4 p.3]"), cite tokens ("[[…]]") and Markdown marks removed. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .replace(/\[[PF]\d+:c[^\]]*\]/g, " ")
    .replace(/[#*_>`|]/g, " ");
}

/** Short stable hash (FNV-1a), to tell whether a document changed since its page map was made. */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
