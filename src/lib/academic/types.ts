import type { SearchFilters } from "./filters";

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
  isRetracted: boolean;
  /** ISO country codes of the authors' institutions. */
  authorCountries: string[];
  sources: PaperSource[];
};

export type SearchInput = {
  query: string;
  filters: SearchFilters;
  perPage: number;
};

export type SearchResult = {
  drafts: PaperDraft[];
  totalResults: number | null;
};

export class AcademicSearchError extends Error {
  /** True when the source was busy or unreachable, so trying again shortly should work. */
  readonly retryable: boolean;

  constructor(message: string, { retryable = true }: { retryable?: boolean } = {}) {
    super(message);
    this.retryable = retryable;
  }
}
