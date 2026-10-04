/**
 * Citation files for reference managers: BibTeX (.bib) and RIS (.ris), built from stored Paper metadata
 * only (authors, year, title, venue, DOI, URL; never page numbers). Pure.
 */
import { sanitiseName } from "@/lib/uploads/kinds";
import type { CitationFormat } from "./formats";

export type CitationRecord = { id: string; authors: string[]; year: number | null; title: string; venue: string | null; doi: string | null; url: string | null };

type PaperLike = { id: string; authors: unknown; year: number | null; title: string; venue: string | null; doi: string | null; landingUrl: string | null };

export function citationRecord(paper: PaperLike): CitationRecord {
  const authors = Array.isArray(paper.authors)
    ? paper.authors.map((a) => (typeof a === "string" ? a : typeof a?.name === "string" ? a.name : "")).map((n) => n.trim()).filter(Boolean)
    : [];
  const doi = paper.doi?.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") || null;
  return {
    id: paper.id,
    authors,
    year: paper.year,
    title: paper.title.trim(),
    venue: paper.venue?.trim() || null,
    doi,
    url: paper.landingUrl?.trim() || (doi ? `https://doi.org/${doi}` : null),
  };
}

/** "John Kelechi Smith" → "Smith, John Kelechi"; names already written "Surname, Given" are kept. */
export function invertName(name: string): string {
  if (name.includes(",")) return name;
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return name;
  const surname = parts.pop()!;
  return `${surname}, ${parts.join(" ")}`;
}

const ascii = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]/g, "");

/** "smith2021microfinance"; repeats get a, b, c. */
function citeKey(record: CitationRecord, used: Set<string>): string {
  const surname = ascii(invertName(record.authors[0] ?? "").split(",")[0] ?? "").toLowerCase() || "anon";
  const word = record.title.split(/\s+/).map(ascii).find((w) => w.length > 3)?.toLowerCase() ?? "";
  const base = `${surname}${record.year ?? "nd"}${word}`;
  let key = base;
  for (let i = 0; used.has(key); i++) key = `${base}${String.fromCharCode(97 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ""}`;
  used.add(key);
  return key;
}

/** Characters with a meaning in BibTeX are escaped; the rest (including accents) stays as UTF-8. */
function bibEscape(value: string): string {
  return value
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/\s+/g, " ")
    .trim();
}

export function toBibtex(records: CitationRecord[]): string {
  const used = new Set<string>();
  return records
    .map((r) => {
      const type = r.venue ? "article" : "misc";
      const fields: [string, string][] = [];
      if (r.authors.length) fields.push(["author", r.authors.map((a) => bibEscape(invertName(a))).join(" and ")]);
      fields.push(["title", `{${bibEscape(r.title)}}`]);
      if (r.venue) fields.push(["journal", bibEscape(r.venue)]);
      if (r.year) fields.push(["year", String(r.year)]);
      if (r.doi) fields.push(["doi", bibEscape(r.doi)]);
      if (r.url) fields.push(["url", r.url.replace(/[{}\s]/g, "")]);
      return `@${type}{${citeKey(r, used)},\n${fields.map(([k, v]) => `  ${k} = {${v}}`).join(",\n")}\n}`;
    })
    .join("\n\n")
    .concat("\n");
}

const risLine = (tag: string, value: string) => `${tag}  - ${value.replace(/\s+/g, " ").trim()}`;

/** RIS uses CRLF line endings and ends each record with "ER  - ". */
export function toRis(records: CitationRecord[]): string {
  return records
    .map((r) =>
      [
        risLine("TY", r.venue ? "JOUR" : "GEN"),
        ...r.authors.map((a) => risLine("AU", invertName(a))),
        ...(r.year ? [risLine("PY", String(r.year))] : []),
        risLine("TI", r.title),
        ...(r.venue ? [risLine("JO", r.venue)] : []),
        ...(r.doi ? [risLine("DO", r.doi)] : []),
        ...(r.url ? [risLine("UR", r.url)] : []),
        "ER  - ",
      ].join("\r\n"),
    )
    .join("\r\n\r\n")
    .concat("\r\n");
}

export function citationFile(records: CitationRecord[], format: CitationFormat): string {
  return format === "bib" ? toBibtex(records) : toRis(records);
}

/** "Microfinance-in-Lagos-references.bib", ASCII only. */
export function citationFileName(title: string, format: CitationFormat): string {
  return sanitiseName(`${title.replace(/[\\/]/g, " ")} references.${format}`.replace(/\s+/g, "-"));
}
