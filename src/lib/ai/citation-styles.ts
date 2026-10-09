/**
 * MLA 9, Chicago (author-date), Vancouver and IEEE: reference text and in-text labels, built only from stored
 * paper metadata (never model text). Pure. APA and Harvard live in `citations.ts`.
 */
import { splitName, type CitationStyleId, type ReferenceParts, type ReferencePaper } from "./citations";

export type NewStyle = "mla" | "chicago" | "vancouver" | "ieee";

export const isNewStyle = (style: CitationStyleId): style is NewStyle =>
  style === "mla" || style === "chicago" || style === "vancouver" || style === "ieee";

/** Vancouver and IEEE number their sources in order of first citation. */
export const isNumericStyle = (style: CitationStyleId) => style === "vancouver" || style === "ieee";

const clean = (title: string) => title.replace(/\s+/g, " ").trim().replace(/[.]$/, "");
const link = (paper: ReferencePaper) => (paper.doi ? `https://doi.org/${paper.doi}` : (paper.landingUrl ?? ""));
const year = (paper: ReferencePaper) => (paper.year ? String(paper.year) : "n.d.");
const quote = (title: string) => (/[?!]$/.test(title) ? `“${title}”` : `“${title}.”`);

/** Given names in full ("Jane K."), as written in the stored author name. */
function given(name: string): string {
  const { surname } = splitName(name);
  if (name.includes(",")) return name.split(",")[1]?.trim() ?? "";
  const at = name.lastIndexOf(surname);
  return at > 0 ? name.slice(0, at).trim() : "";
}

function surnameFirst(name: string): string {
  const { surname } = splitName(name);
  const g = given(name);
  return g ? `${surname}, ${g}` : surname;
}

function natural(name: string): string {
  const { surname } = splitName(name);
  const g = given(name);
  return g ? `${g} ${surname}` : surname;
}

/** MLA: Smith, Jane, and John Lee. "Title." Venue, 2021, https://doi.org/… */
function mla(paper: ReferencePaper): ReferenceParts {
  const names = paper.authors.map((a) => a.name);
  let authors = "";
  if (names.length === 1) authors = surnameFirst(names[0]);
  else if (names.length === 2) authors = `${surnameFirst(names[0])}, and ${natural(names[1])}`;
  else if (names.length > 2) authors = `${surnameFirst(names[0])}, et al`;
  const quoted = quote(clean(paper.title));
  const lead = authors ? `${authors}. ${quoted}` : quoted;
  const url = link(paper);
  if (paper.venue) return { lead, venue: paper.venue, venueEnd: `, ${year(paper)}`, tail: url ? `, ${url}.` : "." };
  return { lead, venue: null, tail: ` ${year(paper)}${url ? `, ${url}` : ""}.` };
}

/** Chicago author-date: Smith, Jane, and John Lee. 2021. "Title." Venue. https://doi.org/… */
function chicago(paper: ReferencePaper): ReferenceParts {
  const names = paper.authors.map((a) => a.name);
  let authors = "";
  if (names.length === 1) authors = surnameFirst(names[0]);
  else if (names.length > 1 && names.length <= 10) {
    authors = `${[surnameFirst(names[0]), ...names.slice(1, -1).map(natural)].join(", ")}, and ${natural(names[names.length - 1])}`;
  } else if (names.length > 10) authors = `${[surnameFirst(names[0]), ...names.slice(1, 7).map(natural)].join(", ")}, et al`;
  const url = link(paper);
  return { lead: `${authors ? `${authors}. ` : ""}${year(paper)}. ${quote(clean(paper.title))}`, venue: paper.venue || null, tail: url ? ` ${url}.` : "" };
}

/** Vancouver: 1. Smith J, Lee K. Title. Venue. 2021. https://doi.org/… */
function vancouver(paper: ReferencePaper, n: number): ReferenceParts {
  const names = paper.authors.map((a) => {
    const { surname, initials } = splitName(a.name);
    return initials ? `${surname} ${initials.replace(/[.\s-]/g, "")}` : surname;
  });
  const authors = names.length > 6 ? `${names.slice(0, 6).join(", ")}, et al` : names.join(", ");
  const url = link(paper);
  return { lead: `${n}. ${authors ? `${authors}. ` : ""}${clean(paper.title)}.`, venue: paper.venue || null, tail: ` ${year(paper)}.${url ? ` ${url}` : ""}` };
}

/** IEEE: [1] J. Smith, K. Lee, and L. Okafor, "Title," Venue, 2021, doi: 10.… */
function ieee(paper: ReferencePaper, n: number): ReferenceParts {
  const names = paper.authors.map((a) => {
    const { surname, initials } = splitName(a.name);
    return initials ? `${initials.replace(/\.(?=[A-Z])/g, ". ")} ${surname}` : surname;
  });
  const authors = names.length > 6 ? `${names[0]} et al.` : names.length > 2 ? `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}` : names.join(" and ");
  const lead = `[${n}] ${authors ? `${authors}, ` : ""}“${clean(paper.title)},”`;
  const doi = paper.doi ? `, doi: ${paper.doi}` : paper.landingUrl ? `, ${paper.landingUrl}` : "";
  if (paper.venue) return { lead, venue: paper.venue, venueEnd: `, ${year(paper)}`, tail: `${doi}.` };
  return { lead, venue: null, tail: ` ${year(paper)}${doi}.` };
}

/** Reference parts for one entry. `n` is the 1-based position of first citation (numeric styles only). */
export function referencePartsFor(style: NewStyle, paper: ReferencePaper, n: number): ReferenceParts {
  if (style === "mla") return mla(paper);
  if (style === "chicago") return chicago(paper);
  return style === "vancouver" ? vancouver(paper, n) : ieee(paper, n);
}

/** In-text label from the Harvard label ("Smith and Lee, 2021"): MLA "Smith and Lee", Chicago "Smith and Lee 2021", numeric "[n]". */
export function inTextLabelFor(style: NewStyle, harvard: string, n: number): string {
  if (style === "vancouver" || style === "ieee") return `[${n}]`;
  const m = /^(.+?), ((?:\d{4}|n\.d\.)[a-z]?)$/.exec(harvard);
  if (!m) return harvard;
  return style === "mla" ? m[1] : `${m[1]} ${m[2]}`;
}

/** Joins the labels of one citation: "(Smith 2021; Lee 2020)" for author styles, "[1], [2]" for numeric labels. */
export function joinCitationLabels(labels: string[]): string {
  if (labels.length && labels.every((l) => /^\[\d+\]$/.test(l))) return labels.join(", ");
  return `(${labels.join("; ")})`;
}
