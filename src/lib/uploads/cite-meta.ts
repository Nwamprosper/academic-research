/**
 * Citation details of an uploaded document. Found, in this order, from the PDF's own metadata, the text of its
 * front page, and (when a DOI is printed on the front page) the record Crossref or OpenAlex holds for that DOI.
 * Nothing is guessed: a field the document and the registry do not state stays empty, and a document without
 * enough details is cited as "Unpublished document" until the student confirms or edits them.
 */
import { titleSimilarity } from "@/lib/rag/source-record";
import { normalizeDoi } from "@/lib/academic/doi";

export type CiteMeta = {
  /** Author names as printed ("Jane A. Doe" or "Doe, J. A."). */
  authors: string[];
  year: number | null;
  title: string | null;
  /** Journal, book or publisher. */
  source: string | null;
  doi: string | null;
  volume?: string | null;
  issue?: string | null;
  pages?: string | null;
  /** Where the details came from; "user" once the student has saved the form. */
  origin: "metadata" | "front-page" | "registry" | "user" | "none";
  confirmed: boolean;
};

export const EMPTY_CITE: CiteMeta = { authors: [], year: null, title: null, source: null, doi: null, origin: "none", confirmed: false };

/** True when a reference can be printed in author-year form: an author, a year and a title are all known. */
export function citeComplete(c: CiteMeta | null | undefined): c is CiteMeta & { title: string; year: number } {
  return Boolean(c && c.authors.length && c.year && c.title);
}

export function parseCiteMeta(value: unknown): CiteMeta | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  const year = typeof v.year === "number" && v.year >= 1500 && v.year <= new Date().getFullYear() + 1 ? v.year : null;
  return {
    authors: Array.isArray(v.authors) ? v.authors.filter((a): a is string => typeof a === "string" && a.trim().length > 0).map((a) => a.trim()) : [],
    year,
    title: str(v.title),
    source: str(v.source),
    doi: normalizeDoi(str(v.doi)),
    volume: str(v.volume),
    issue: str(v.issue),
    pages: str(v.pages),
    origin: v.origin === "metadata" || v.origin === "front-page" || v.origin === "registry" || v.origin === "user" ? v.origin : "none",
    confirmed: v.confirmed === true,
  };
}

/** The title the student sees and the reference uses when details are incomplete: the stored title, else the file name without its extension. */
export function displayTitle(fileName: string, cite: CiteMeta | null | undefined): string {
  return cite?.title ?? fileName.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_]+/g, " ").trim();
}

/* ------------------------------------------------------------------ front page */

const YEAR_CUE = /\b(?:published|publication\s+date|received|accepted|available\s+online|copyright|©|volume|vol\.|issue)\b/i;
const NAME = String.raw`[A-Z][\p{L}'’.-]+`;
const PERSON = new RegExp(String.raw`^${NAME}(?:\s+(?:[A-Z]\.?|${NAME}|van|von|de|der|da|del|bin|al)){0,3}$`, "u");

function cleanName(raw: string): string {
  return raw.replace(/[*†‡§¶∗\d]+$/u, "").replace(/\s+/g, " ").trim();
}

/** Names in an author line ("Jane Doe, John Smith and Ada Lovelace"), or null when the line does not read as names. */
export function authorsFromLine(line: string): string[] | null {
  if (/[:;@/\\()[\]]|\b(?:university|department|school|faculty|institute|college|journal|abstract|keywords?|received|doi)\b/i.test(line)) return null;
  const parts = line
    .replace(/\s+(?:and|&)\s+/gi, ", ")
    .split(/\s*,\s*/)
    .map(cleanName)
    .filter(Boolean);
  if (parts.length < 1 || parts.length > 8) return null;
  return parts.every((p) => PERSON.test(p) && p.split(" ").length >= 2) ? parts : null;
}

/** Details the first page states. Conservative: a field is filled only when it reads unambiguously. */
export function frontPageCite(firstPage: string): Partial<CiteMeta> {
  const lines = firstPage
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 40);
  const out: Partial<CiteMeta> = {};

  const doiMatch = /\b(10\.\d{4,9}\/[^\s"<>]+)/i.exec(firstPage);
  if (doiMatch) out.doi = normalizeDoi(doiMatch[1].replace(/[.,;)\]]+$/, ""));

  for (const line of lines) {
    if (!YEAR_CUE.test(line)) continue;
    const years = [...line.matchAll(/\b(19[5-9]\d|20[0-4]\d)\b/g)].map((m) => Number(m[1]));
    if (years.length) {
      out.year = Math.max(...years.filter((y) => y <= new Date().getFullYear() + 1), 0) || undefined;
      if (out.year) break;
    }
  }

  // Authors: the first line that reads as a list of names; the title is the nearest line above it that reads as a title.
  const limit = Math.min(lines.length, 14);
  for (let a = 1; a < limit; a++) {
    const authors = authorsFromLine(lines[a]);
    if (!authors) continue;
    for (let t = a - 1; t >= Math.max(0, a - 3); t--) {
      const words = lines[t].split(" ").length;
      if (words < 3 || words > 25 || /^(?:abstract|keywords?|introduction|original|research|review|article|doi|https?:)/i.test(lines[t]) || /\d{4}/.test(lines[t]) || /:/.test(lines[t].slice(0, 14))) continue;
      out.title = lines[t];
      out.authors = authors;
      return out;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ registry lookup */

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

function yearOf(parts: unknown): number | null {
  const y = Array.isArray(parts) && Array.isArray(parts[0]) ? Number(parts[0][0]) : NaN;
  return Number.isFinite(y) ? y : null;
}

const first = (v: unknown): string | null => (Array.isArray(v) && typeof v[0] === "string" && v[0].trim() ? v[0].replace(/<[^>]+>/g, "").trim() : null);

/** What Crossref returns for a DOI, or null. Only fields it states are used. */
export async function crossrefCite(doi: string, fetcher: Fetcher = fetch): Promise<Partial<CiteMeta> | null> {
  try {
    const res = await fetcher(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { headers: { "User-Agent": "Libresci (mailto:support@libresci.com)" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const message = ((await res.json()) as { message?: Record<string, unknown> }).message;
    if (!message) return null;
    const authors = Array.isArray(message.author)
      ? (message.author as { given?: string; family?: string; name?: string }[])
          .map((a) => (a.family ? `${a.family}, ${a.given ?? ""}`.replace(/,\s*$/, "") : (a.name ?? "")))
          .filter(Boolean)
      : [];
    return {
      authors,
      year: yearOf((message["issued"] as { "date-parts"?: unknown } | undefined)?.["date-parts"]) ?? yearOf((message["published"] as { "date-parts"?: unknown } | undefined)?.["date-parts"]),
      title: first(message.title),
      source: first(message["container-title"]) ?? (typeof message.publisher === "string" ? message.publisher : null),
      volume: typeof message.volume === "string" ? message.volume : null,
      issue: typeof message.issue === "string" ? message.issue : null,
      pages: typeof message.page === "string" ? message.page : null,
      doi,
    };
  } catch {
    return null;
  }
}

/** What OpenAlex returns for a DOI, or null. */
export async function openAlexCite(doi: string, fetcher: Fetcher = fetch): Promise<Partial<CiteMeta> | null> {
  try {
    const res = await fetcher(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const w = (await res.json()) as {
      title?: string;
      publication_year?: number;
      authorships?: { author?: { display_name?: string } }[];
      primary_location?: { source?: { display_name?: string } | null } | null;
      biblio?: { volume?: string | null; issue?: string | null; first_page?: string | null; last_page?: string | null };
    };
    const pages = w.biblio?.first_page ? [w.biblio.first_page, w.biblio.last_page].filter(Boolean).join("-") : null;
    return {
      authors: (w.authorships ?? []).map((a) => a.author?.display_name ?? "").filter(Boolean),
      year: typeof w.publication_year === "number" ? w.publication_year : null,
      title: w.title ?? null,
      source: w.primary_location?.source?.display_name ?? null,
      volume: w.biblio?.volume ?? null,
      issue: w.biblio?.issue ?? null,
      pages,
      doi,
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ putting it together */

const nonEmpty = <T,>(v: T | null | undefined): v is T => v != null && (!Array.isArray(v) || v.length > 0) && v !== "";

/** `base` with every empty field filled from `extra`; a known value is never overwritten. */
function fill(base: CiteMeta, extra: Partial<CiteMeta>, origin: CiteMeta["origin"]): CiteMeta {
  const next = { ...base };
  let used = false;
  for (const key of ["authors", "year", "title", "source", "doi", "volume", "issue", "pages"] as const) {
    if (!nonEmpty(base[key]) && nonEmpty(extra[key])) {
      (next as Record<string, unknown>)[key] = extra[key];
      used = true;
    }
  }
  if (used && base.origin === "none") next.origin = origin;
  return next;
}

export type MetaInput = {
  /** PDF information dictionary values, when the file has them. */
  pdfInfo?: { title?: string | null; author?: string | null } | null;
  /** Text of the first page. */
  firstPage: string;
};

/**
 * Details for an uploaded document. The registry lookup runs only for a DOI printed on the first page, and its
 * record is used only when its title agrees with any title already read from the document (a DOI in a reference
 * list or a link must not stand in for the document's own).
 */
export async function findCiteMeta(input: MetaInput, fetcher: Fetcher = fetch): Promise<CiteMeta> {
  let cite: CiteMeta = { ...EMPTY_CITE };

  const metaTitle = input.pdfInfo?.title?.trim();
  const metaAuthor = input.pdfInfo?.author?.trim();
  const metaAuthors = metaAuthor ? metaAuthor.split(/\s*(?:;|,\s*(?=[A-Z][\p{L}'’.-]+\s+[A-Z])|\band\b|&)\s*/u).map((a) => a.trim()).filter((a) => a.split(" ").length >= 2 || /,/.test(a)) : [];
  // A title such as "Microsoft Word - draft.docx" is software noise, not a title.
  const metaTitleOk = metaTitle && metaTitle.split(" ").length >= 3 && !/\.(?:docx?|pdf|tex)\b|^microsoft\b|^untitled/i.test(metaTitle);
  cite = fill(cite, { title: metaTitleOk ? metaTitle : null, authors: metaAuthors }, "metadata");

  const front = frontPageCite(input.firstPage);
  cite = fill(cite, front, "front-page");

  const doi = front.doi ?? null;
  if (doi) {
    const registry = (await crossrefCite(doi, fetcher)) ?? (await openAlexCite(doi, fetcher));
    const known = cite.title;
    if (registry && (!known || !registry.title || titleSimilarity(known, registry.title) >= 0.6)) {
      // The registry is authoritative for the work it describes: its values replace anything read heuristically.
      cite = { ...cite, ...Object.fromEntries(Object.entries(registry).filter(([, v]) => nonEmpty(v as never))), origin: "registry" } as CiteMeta;
    } else {
      cite = { ...cite, doi };
    }
  }
  return { ...cite, confirmed: false };
}
