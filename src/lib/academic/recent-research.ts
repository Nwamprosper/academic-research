import "server-only";
import { countryName } from "./countries";

/** A recently published paper, built only from OpenAlex metadata (title, authors, venue, date). */
export type RecentPaper = {
  id: string;
  title: string;
  authors: string;
  country: string;
  date: string;
  field: string | null;
  venue: string | null;
  url: string;
};

type OpenAlexWork = {
  id?: string;
  doi?: string | null;
  title?: string | null;
  publication_date?: string | null;
  authorships?: { author?: { display_name?: string | null }; countries?: string[] | null }[];
  primary_topic?: { field?: { display_name?: string | null } | null } | null;
  primary_location?: { landing_page_url?: string | null; source?: { display_name?: string | null } | null } | null;
};

const WINDOW_DAYS = 60;
const PER_DOMAIN = 25;
const MAX_TITLE = 120;
const CACHE_SECONDS = 60 * 60 * 6;
/** OpenAlex domains: life, social, physical and health sciences, one request each so the pool spans fields. */
const DOMAINS = [1, 2, 3, 4];

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function trimTitle(raw: string, max = MAX_TITLE) {
  const plain = raw.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:–-]+$/, "")}…`;
}

/** Keeps works with a title, a link, a date and at least one author country; nothing else is inferred. */
export function toRecentPaper(work: OpenAlexWork): RecentPaper | null {
  const title = work.title ? trimTitle(work.title) : "";
  const url = work.doi || work.primary_location?.landing_page_url;
  const authorships = work.authorships ?? [];
  const first = authorships[0]?.author?.display_name?.trim();
  const code = authorships.find((a) => a.countries?.length)?.countries?.[0];
  if (!work.id || !title || !url || !first || !code || !work.publication_date) return null;
  return {
    id: work.id,
    title,
    authors: authorships.length > 1 ? `${first} et al.` : first,
    country: countryName(code),
    date: work.publication_date,
    field: work.primary_topic?.field?.display_name ?? null,
    venue: work.primary_location?.source?.display_name ?? null,
    url,
  };
}

async function fetchDomain(domain: number): Promise<RecentPaper[]> {
  const today = new Date();
  const from = new Date(today.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const params = new URLSearchParams({
    filter: [
      `from_publication_date:${isoDate(from)}`,
      `to_publication_date:${isoDate(today)}`,
      "type:article",
      "has_doi:true",
      "is_paratext:false",
      "is_retracted:false",
      "language:en",
      "primary_location.source.type:journal",
      "primary_location.source.is_core:true",
      `primary_topic.domain.id:domains/${domain}`,
    ].join(","),
    sort: "cited_by_count:desc",
    per_page: String(PER_DOMAIN),
    select: "id,doi,title,publication_date,authorships,primary_topic,primary_location",
  });
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);

  try {
    const response = await fetch(`https://api.openalex.org/works?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
      next: { revalidate: CACHE_SECONDS },
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { results?: OpenAlexWork[] };
    return (data.results ?? []).map(toRecentPaper).filter((p): p is RecentPaper => p !== null);
  } catch (error) {
    console.error(`Recent research unavailable (domain ${domain}):`, (error as Error).message);
    return [];
  }
}

/**
 * Pool of well-cited articles published in the last 60 days in core journals, across the four
 * OpenAlex domains. Cached for 6 hours; [] when OpenAlex is unavailable.
 */
export async function getRecentResearch(): Promise<RecentPaper[]> {
  const groups = await Promise.all(DOMAINS.map(fetchDomain));
  const seen = new Set<string>();
  return groups.flat().filter((paper) => !seen.has(paper.id) && Boolean(seen.add(paper.id)));
}
