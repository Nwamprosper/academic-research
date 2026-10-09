import "server-only";
import { normalizeDoi, paperKey } from "./doi";
import { nigeriaStatesFor, parseRegionKey, studyLocationPlaces, type SearchFilters, type SortId } from "./filters";
import { openAlexFetch } from "./openalex-fetch";
import { resolvePlaceInstitutions } from "./regions";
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
  "is_retracted",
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
  authorships?: OpenAlexAuthorship[];
  primary_location?: OpenAlexLocation;
  best_oa_location?: OpenAlexLocation;
  open_access?: { is_oa?: boolean; oa_url?: string | null } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  cited_by_count?: number | null;
  is_retracted?: boolean | null;
};

type OpenAlexAuthorship = {
  author?: { display_name?: string | null; orcid?: string | null };
  countries?: string[] | null;
};

/** Distinct ISO country codes of the authors' institutions, in first-author order. */
export function authorCountriesOf(authorships: OpenAlexAuthorship[] | null | undefined): string[] {
  return Array.from(new Set((authorships ?? []).flatMap((a) => a.countries ?? []).filter((c) => /^[A-Z]{2}$/.test(c))));
}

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

const SORT_PARAM: Record<SortId, string | null> = {
  relevance: null,
  newest: "publication_date:desc",
  "most-cited": "cited_by_count:desc",
};

/**
 * OpenAlex filter string. Values within one filter are OR-ed (`|`); different filters are AND-ed.
 * Returns null when a sub-national selection matches no institutions, so nothing can match.
 */
export async function buildFilter(f: SearchFilters): Promise<string | null> {
  const parts: string[] = [];
  if (f.openAccessOnly) parts.push("is_oa:true");
  if (f.yearFrom) parts.push(`from_publication_date:${f.yearFrom}-01-01`);
  if (f.yearTo) parts.push(`to_publication_date:${f.yearTo}-12-31`);
  if (f.continents.length) parts.push(`authorships.institutions.continent:${f.continents.join("|")}`);
  if (f.countries.length) parts.push(`authorships.institutions.country_code:${f.countries.join("|")}`);

  const states = nigeriaStatesFor(f);
  const regions = f.regions.flatMap((key) => parseRegionKey(key) ?? []);
  if (states.length || regions.length) {
    let ids: string[];
    try {
      ({ ids } = await resolvePlaceInstitutions(states, regions));
    } catch (error) {
      throw new AcademicSearchError(`OpenAlex institutions could not be loaded: ${(error as Error).message}`);
    }
    if (ids.length === 0) return null;
    parts.push(`authorships.institutions.lineage:${ids.join("|")}`);
  }

  const places = studyLocationPlaces(f.studyLocation);
  if (places.length) {
    const terms = places.map((p) => (p.includes(" ") ? `"${p}"` : p));
    parts.push(`title_and_abstract.search:${terms.join("|")}`);
  }
  if (f.types.length) parts.push(`type:${f.types.join("|")}`);
  if (f.languages.length) parts.push(`language:${f.languages.join("|")}`);
  if (f.fields.length) parts.push(`primary_topic.field.id:${f.fields.map((id) => `fields/${id}`).join("|")}`);
  if (f.minCitations && f.minCitations > 0) parts.push(`cited_by_count:>${f.minCitations - 1}`);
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
    isRetracted: Boolean(work.is_retracted),
    authorCountries: authorCountriesOf(work.authorships),
    sources: ["openalex"],
  };
}

export type PaperFacts = { openalexId: string; isRetracted: boolean; authorCountries: string[] };

/**
 * Retraction status and author countries for stored papers, fetched fresh so papers saved before these
 * fields existed (or retracted since) are judged correctly. Up to 50 works per request.
 */
export async function fetchPaperFacts(openalexIds: string[]): Promise<PaperFacts[]> {
  const out: PaperFacts[] = [];
  for (let i = 0; i < openalexIds.length; i += 50) {
    const batch = openalexIds.slice(i, i + 50);
    const params = new URLSearchParams({
      filter: `openalex:${batch.join("|")}`,
      "per-page": "50",
      select: "id,is_retracted,authorships",
    });
    if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
    if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
    const response = await openAlexFetch(`${OPENALEX_WORKS}?${params}`, { lane: "user", cache: "no-store" });
    if (!response.ok) throw new AcademicSearchError(`OpenAlex returned ${response.status} ${response.statusText}`);
    const data = (await response.json()) as OpenAlexResponse;
    for (const work of data.results ?? []) {
      out.push({ openalexId: shortId(work.id), isRetracted: Boolean(work.is_retracted), authorCountries: authorCountriesOf(work.authorships) });
    }
  }
  return out;
}

export async function searchOpenAlex(input: SearchInput): Promise<SearchResult> {
  const params = new URLSearchParams({
    search: input.query,
    "per-page": String(input.perPage),
    select: SELECT_FIELDS,
  });
  const filter = await buildFilter(input.filters);
  if (filter === null) return { drafts: [], totalResults: 0 };
  if (filter) params.set("filter", filter);
  const sort = SORT_PARAM[input.filters.sort];
  if (sort) params.set("sort", sort);
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);

  let response: Response;
  try {
    response = await openAlexFetch(`${OPENALEX_WORKS}?${params}`, { lane: "user", cache: "no-store" });
  } catch (error) {
    throw new AcademicSearchError(`OpenAlex could not be reached: ${(error as Error).message}`);
  }

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new AcademicSearchError(`OpenAlex returned ${response.status} ${response.statusText}`, { retryable });
  }

  const data = (await response.json()) as OpenAlexResponse;
  const drafts = (data.results ?? []).map(toDraft).filter((d): d is PaperDraft => d !== null);
  return { drafts, totalResults: data.meta?.count ?? null };
}
