export type PaperSource = "openalex" | "semantic_scholar" | "unpaywall";

export type PaperAuthor = {
  name: string;
  orcid: string | null;
};

/** A paper exactly as returned by the academic APIs, before it is stored. */
export type PaperDraft = {
  key: string;
  doi: string | null;
  openalexId: string | null;
  semanticScholarId: string | null;
  title: string;
  authors: PaperAuthor[];
  year: number | null;
  venue: string | null;
  abstract: string | null;
  landingUrl: string | null;
  isOpenAccess: boolean;
  oaPdfUrl: string | null;
  citedByCount: number | null;
  sources: PaperSource[];
};

export type SearchInput = {
  query: string;
  yearFrom: number | null;
  yearTo: number | null;
  openAccessOnly: boolean;
  perPage: number;
};

export type SearchResult = {
  drafts: PaperDraft[];
  totalResults: number | null;
};

export class AcademicSearchError extends Error {}
