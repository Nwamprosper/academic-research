import "server-only";
import { countryName } from "./countries";

export type TrendingTopic = { label: string; query: string; works: number };

/** One carousel group: `code` is an ISO 3166-1 alpha-2 code, or null for the worldwide group. */
export type TrendingGroup = { code: string | null; name: string; topics: TrendingTopic[] };

type GroupByResponse = {
  group_by?: { key?: string; key_display_name?: string | null; count?: number }[];
};

const WINDOW_DAYS = 30;
const MAX_TOPICS = 6;
const MAX_COUNTRY_TOPICS = 5;
const MAX_LABEL = 38;
const DAY_SECONDS = 60 * 60 * 24;
/** Six hours: the 30-day window shifts slowly, but the home dashboard should not show day-old counts. */
const REVALIDATE_SECONDS = 60 * 60 * 6;
/** Spaces out the parallel requests so a cold cache stays under OpenAlex's 10 requests per second. */
const STAGGER_MS = 120;

export const TRENDING_COUNTRIES = ["NG", "GH", "KE", "ZA", "EG", "GB", "US", "CA", "IN", "CN", "BR", "DE", "AU"];

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Shortens OpenAlex topic names ("A, B and C in D") for a chip; the full name is still searched. */
export function shortTopicLabel(name: string) {
  const plain = name.replace(/\s*\([^)]*\)/g, "").trim();
  if (plain.length <= MAX_LABEL) return plain;
  for (const separator of [":", ";", ",", " and "]) {
    const head = plain.split(separator)[0].trim().replace(/[\s,;:]+$/, "");
    if (head.length >= 12 && head.length <= MAX_LABEL) return head;
  }
  const cut = plain.slice(0, MAX_LABEL);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:]+(and|of|in|for|the)?$/i, "")}…`;
}

/** Turns an OpenAlex group_by response into de-duplicated chips, most-published first. */
export function topicsFromGroups(data: GroupByResponse, limit: number): TrendingTopic[] {
  const seen = new Set<string>();
  const topics: TrendingTopic[] = [];
  for (const group of data.group_by ?? []) {
    const name = group.key_display_name?.trim();
    if (!name || !group.key || group.key === "unknown") continue;
    const label = shortTopicLabel(name);
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    topics.push({ label, query: name, works: group.count ?? 0 });
    if (topics.length === limit) break;
  }
  return topics;
}

/**
 * Most-published OpenAlex topics over the last 30 days (works grouped by primary topic),
 * optionally restricted to works with an author affiliated in `countryCode`.
 * Cached for 6 hours; returns [] when OpenAlex is unavailable so the UI can hide the group.
 */
async function fetchTrending(countryCode: string | null, limit: number): Promise<TrendingTopic[]> {
  const today = new Date();
  const from = new Date(today.getTime() - WINDOW_DAYS * DAY_SECONDS * 1000);
  const filters = [`from_publication_date:${isoDate(from)}`, `to_publication_date:${isoDate(today)}`];
  if (countryCode) filters.push(`authorships.institutions.country_code:${countryCode}`);
  const params = new URLSearchParams({ filter: filters.join(","), group_by: "primary_topic.id" });
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(`https://api.openalex.org/works?${params}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
        next: { revalidate: REVALIDATE_SECONDS },
      });
      if (response.status === 429 && attempt === 0) {
        await sleep(1_000);
        continue;
      }
      if (!response.ok) return [];
      return topicsFromGroups((await response.json()) as GroupByResponse, limit);
    } catch (error) {
      console.error(`Trending topics unavailable (${countryCode ?? "global"}):`, (error as Error).message);
      return [];
    }
  }
  return [];
}

export function getTrendingTopics(): Promise<TrendingTopic[]> {
  return fetchTrending(null, MAX_TOPICS);
}

/**
 * Worldwide group first, then one group per country in `TRENDING_COUNTRIES`, fetched in parallel.
 * Groups whose request failed (or returned nothing) are left out; [] means hide the section.
 */
export async function getTrendingByCountry(worldwideName: string): Promise<TrendingGroup[]> {
  const codes: (string | null)[] = [null, ...TRENDING_COUNTRIES];
  const groups = await Promise.all(
    codes.map(async (code, i): Promise<TrendingGroup> => {
      if (i > 0) await sleep(i * STAGGER_MS);
      const topics = await fetchTrending(code, MAX_COUNTRY_TOPICS);
      return { code, name: code ? countryName(code) : worldwideName, topics };
    }),
  );
  return groups.filter((group) => group.topics.length > 0);
}
