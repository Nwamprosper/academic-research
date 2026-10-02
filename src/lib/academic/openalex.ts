import "server-only";
import { normalizeDoi, paperKey } from "./doi";
import { AcademicSearchError, type PaperDraft, type SearchInput, type SearchResult } from "./types";

const OPENALEX_WORKS = "https://api.openalex.org/works";

const SELECT_FIELDS = [
  "id",
  "doi",
  "display_name",
  "publication_year",
  "authorships",
  "primary_location",
  "best_oa_location",
  "open_access",
  "abstract_inverted_index",
  "cited_by_count",
].join(",");

type OpenAlexLocation = {
  landing_page_url?: string | null;
  pdf_url?: string | null;
  source?: { display_name?: string | null } | null;
} | null;

type OpenAlexWork = {
  id: string;
  doi?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  authorships?: { author?: { display_name?: string | null; orcid?: string | null } }[];
  primary_location?: OpenAlexLocation;
  best_oa_location?: OpenAlexLocation;
  open_access?: { is_oa?: boolean; oa_url?: string | null } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  cited_by_count?: number | null;
};

type OpenAlexResponse = {
  meta?: { count?: number };
  results?: OpenAlexWork[];
};

export function reconstructAbstract(index: Record<string, number[]> | null | undefined): string | null {
  if (!index) return null;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions) words[position] = word;
  }
  const text = words.filter(Boolean).join(" ").trim();
  return text || null;
}

function shortId(id: string) {
  return id.replace(/^https?:\/\/openalex\.org\//, "");
}

function buildFilter(input: SearchInput) {
  const parts: string[] = [];
  if (input.openAccessOnly) parts.push("is_oa:true");
  if (input.yearFrom) parts.push(`from_publication_date:${input.yearFrom}-01-01`);
  if (input.yearTo) parts.push(`to_publication_date:${input.yearTo}-12-31`);
  return parts.join(",");
}

function toDraft(work: OpenAlexWork): PaperDraft | null {
  const title = work.display_name?.trim();
  const openalexId = shortId(work.id);
  const doi = normalizeDoi(work.doi);
  const key = paperKey(doi, openalexId);
  if (!title || !key) return null;

  const isOpenAccess = Boolean(work.open_access?.is_oa);
  const oaPdfUrl = isOpenAccess
    ? work.best_oa_location?.pdf_url || work.primary_location?.pdf_url || null
    : null;

  return {
    key,
    doi,
    openalexId,
    semanticScholarId: null,
    title,
    authors: (work.authorships ?? [])
      .map((a) => ({
        name: a.author?.display_name?.trim() ?? "",
        orcid: a.author?.orcid ?? null,
      }))
      .filter((a) => a.name),
    year: work.publication_year ?? null,
    venue: work.primary_location?.source?.display_name ?? null,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    landingUrl:
      work.primary_location?.landing_page_url ||
      (isOpenAccess ? work.open_access?.oa_url || work.best_oa_location?.landing_page_url : null) ||
      null,
    isOpenAccess,
    oaPdfUrl,
    citedByCount: work.cited_by_count ?? null,
    sources: ["openalex"],
  };
}

export async function searchOpenAlex(input: SearchInput): Promise<SearchResult> {
  const params = new URLSearchParams({
    search: input.query,
    "per-page": String(input.perPage),
    select: SELECT_FIELDS,
  });
  const filter = buildFilter(input);
  if (filter) params.set("filter", filter);
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);

  let response: Response;
  try {
    response = await fetch(`${OPENALEX_WORKS}?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (error) {
    throw new AcademicSearchError(`OpenAlex could not be reached: ${(error as Error).message}`);
  }

  if (!response.ok) {
    throw new AcademicSearchError(`OpenAlex returned ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as OpenAlexResponse;
  const drafts = (data.results ?? []).map(toDraft).filter((d): d is PaperDraft => d !== null);
  return { drafts, totalResults: data.meta?.count ?? null };
}
