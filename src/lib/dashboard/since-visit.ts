import { normalizeTopic } from "@/lib/topic";

const DAY_MS = 24 * 60 * 60 * 1000;
/** A very old last visit is capped, so the query stays meaningful and the copy says so. */
export const SINCE_VISIT_MAX_DAYS = 60;
export const SINCE_VISIT_TOPICS = 3;
export const SINCE_VISIT_PAPERS = 3;

export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** The publication date to search from: the previous visit's day, never more than 60 days back. */
export function sinceVisitFrom(lastVisitAt: Date, now: Date): { from: Date; capped: boolean } {
  const floor = new Date(now.getTime() - SINCE_VISIT_MAX_DAYS * DAY_MS);
  return lastVisitAt < floor ? { from: floor, capped: true } : { from: lastVisitAt, capped: false };
}

/** OpenAlex filter values are comma- and pipe-separated, so those characters are removed from the topic. */
export function sanitiseFilterText(text: string) {
  return text.replace(/[,|:!"]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * OpenAlex `/works` query for papers on `topic` published from `from` to `now` (inclusive days):
 * title-and-abstract match, no paratext or retractions, newest first.
 */
export function buildSinceVisitParams(
  topic: string,
  from: Date,
  now: Date,
  { perPage = SINCE_VISIT_PAPERS, mailto, apiKey }: { perPage?: number; mailto?: string; apiKey?: string } = {},
): URLSearchParams {
  const params = new URLSearchParams({
    filter: [
      `title_and_abstract.search:${sanitiseFilterText(topic)}`,
      `from_publication_date:${isoDay(from)}`,
      `to_publication_date:${isoDay(now)}`,
      "is_paratext:false",
      "is_retracted:false",
    ].join(","),
    sort: "publication_date:desc",
    per_page: String(perPage),
    select: "id,doi,title,publication_date,primary_location,open_access",
  });
  if (mailto) params.set("mailto", mailto);
  if (apiKey) params.set("api_key", apiKey);
  return params;
}

/** The most recent distinct topics (by `topicKey`), skipping guided projects that have no search topic. */
export function pickSinceVisitTopics<T extends { topic: string; topicKey: string }>(projects: T[], limit = SINCE_VISIT_TOPICS): T[] {
  const seen = new Set<string>();
  const picked: T[] = [];
  for (const project of projects) {
    const key = project.topicKey || normalizeTopic(project.topic);
    if (key.length < 3 || seen.has(key)) continue;
    seen.add(key);
    picked.push(project);
    if (picked.length === limit) break;
  }
  return picked;
}
