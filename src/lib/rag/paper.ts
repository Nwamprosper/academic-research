import type { PaperMeta } from "./types";

type PaperRowLike = {
  id: string;
  title: string;
  authors: unknown;
  year: number | null;
  venue: string | null;
  doi: string | null;
  landingUrl: string | null;
  isOpenAccess: boolean;
  oaPdfUrl: string | null;
  abstract: string | null;
};

/** `Paper.authors` is JSON (`{ name, orcid }[]`); anything malformed is dropped, never guessed. */
export function parseAuthors(value: unknown): { name: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((a) => (typeof a === "string" ? a : a && typeof a === "object" && "name" in a ? a.name : null))
    .filter((name): name is string => typeof name === "string" && name.trim().length > 0)
    .map((name) => ({ name: name.trim() }));
}

export function toPaperMeta(row: PaperRowLike): PaperMeta {
  return {
    id: row.id,
    title: row.title,
    authors: parseAuthors(row.authors),
    year: row.year,
    venue: row.venue,
    doi: row.doi,
    landingUrl: row.landingUrl,
    isOpenAccess: row.isOpenAccess,
    oaPdfUrl: row.oaPdfUrl,
    abstract: row.abstract,
  };
}
