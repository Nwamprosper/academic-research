/** Placing the company's organisational chart in the report text. Pure and client-safe. */
export function insertOrganogramToken(markdown: string, figureId: string): string {
  const lines = markdown.split("\n");
  const chapterStart = lines.findIndex((l) => /^##\s+Chapter\s+(2|II|Two)\b/i.test(l));
  if (chapterStart < 0) return markdown;
  let chapterEnd = lines.findIndex((l, i) => i > chapterStart && /^##\s+(?!#)/.test(l));
  if (chapterEnd < 0) chapterEnd = lines.length;
  // Prefer the end of the structure subsection.
  let at = chapterEnd;
  const sub = lines.findIndex((l, i) => i > chapterStart && i < chapterEnd && /^###\s+.*(organi[sz]ation(al)?\s+structure|organogram|structure)/i.test(l));
  if (sub >= 0) {
    const next = lines.findIndex((l, i) => i > sub && i < chapterEnd && /^###\s/.test(l));
    at = next < 0 ? chapterEnd : next;
  }
  while (at > chapterStart + 1 && lines[at - 1].trim() === "") at--;
  lines.splice(at, 0, "", `[[figure:${figureId}]]`, "");
  return lines.join("\n");
}
