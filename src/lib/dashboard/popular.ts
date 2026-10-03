import { cleanTopic, normalizeTopic } from "@/lib/topic";

/** A topic must be searched by at least this many different users before it is shown to anyone. */
export const MIN_DISTINCT_USERS = 3;
/** Fewer platform topics than this and the panel falls back to the user's own topics, then trending ones. */
export const MIN_POPULAR_ITEMS = 3;
export const POPULAR_LIMIT = 8;
export const POPULAR_WINDOW_DAYS = 30;

/**
 * One aggregated row from the database: no user ids, only counts per normalised topic, plus `label`, the
 * most common spelling across those searches (an aggregate, used only for capitals such as "Nigeria").
 */
export type PopularRow = { key: string; users: number; searches: number; label?: string | null };

/** The spelling when it normalises to the same key (so it adds only capitals), else the key itself. */
function displayLabel(key: string, spelling: string | null | undefined) {
  return spelling && normalizeTopic(spelling) === key ? cleanTopic(spelling) : cleanTopic(key);
}

export type PopularItem = { label: string; query: string; score: number };
export type PopularSource = "platform" | "own" | "trending";
export type PopularResult = { source: PopularSource; items: PopularItem[] };

/**
 * Applies the privacy threshold and ranks topics by distinct users, then searches.
 * Rows are re-normalised with `normalizeTopic`; when two rows collapse into one key, the larger user
 * count is kept (never the sum, which could exceed the true number of distinct users).
 */
export function rankPlatformTopics(rows: PopularRow[], minUsers = MIN_DISTINCT_USERS, limit = POPULAR_LIMIT): PopularItem[] {
  const merged = new Map<string, PopularRow>();
  for (const row of rows) {
    const key = normalizeTopic(row.key ?? "");
    if (key.length < 3) continue;
    const prev = merged.get(key);
    merged.set(key, {
      key,
      users: Math.max(prev?.users ?? 0, row.users),
      searches: Math.max(prev?.searches ?? 0, row.searches),
      label: prev?.label ?? row.label,
    });
  }
  return [...merged.values()]
    .filter((row) => row.users >= minUsers)
    .sort((a, b) => b.users - a.users || b.searches - a.searches || a.key.localeCompare(b.key))
    .slice(0, limit)
    .map((row) => {
      const label = displayLabel(row.key, row.label);
      return { label, query: label, score: row.users };
    });
}

/** The user's own searches, ranked by how often they ran them (their own spelling is kept). */
export function rankOwnTopics(rows: { key: string; label?: string; searches: number }[], limit = POPULAR_LIMIT): PopularItem[] {
  const merged = new Map<string, { searches: number; label?: string }>();
  for (const row of rows) {
    const key = normalizeTopic(row.key ?? "");
    if (key.length < 3) continue;
    const prev = merged.get(key);
    merged.set(key, { searches: (prev?.searches ?? 0) + row.searches, label: prev?.label ?? row.label });
  }
  return [...merged.entries()]
    .sort((a, b) => b[1].searches - a[1].searches || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, { searches, label }]) => {
      const text = displayLabel(key, label);
      return { label: text, query: text, score: searches };
    });
}

/** Platform topics when there are enough, else the user's own (signed in), else trending topics. */
export function choosePopular(
  { platform, own, trending }: { platform: PopularItem[]; own: PopularItem[] | null; trending: PopularItem[] },
  minItems = MIN_POPULAR_ITEMS,
): PopularResult {
  if (platform.length >= minItems) return { source: "platform", items: platform };
  if (own && own.length >= minItems) return { source: "own", items: own };
  if (trending.length > 0) return { source: "trending", items: trending.slice(0, POPULAR_LIMIT) };
  if (own && own.length > 0) return { source: "own", items: own };
  return { source: "platform", items: platform };
}

/** Bar width in percent relative to the top item (at least 8 so short bars stay visible). */
export function relativeShare(score: number, top: number) {
  if (top <= 0) return 0;
  return Math.max(8, Math.round((score / top) * 100));
}
