import "server-only";

export type TrendingTopic = { label: string; query: string; works: number };

type GroupByResponse = {
  group_by?: { key?: string; key_display_name?: string | null; count?: number }[];
};

const WINDOW_DAYS = 30;
const MAX_TOPICS = 6;
const MAX_LABEL = 38;

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** Shortens OpenAlex topic names ("A, B and C in D") for a chip; the full name is still searched. */
export function shortTopicLabel(name: string) {
  const plain = name.replace(/\s*\([^)]*\)/g, "").trim();
  if (plain.length <= MAX_LABEL) return plain;
  for (const separator of [":", ";", ",", " and "]) {
    const head = plain.split(separator)[0].trim();
    if (head.length >= 12 && head.length <= MAX_LABEL) return head;
  }
  const cut = plain.slice(0, MAX_LABEL);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:]+(and|of|in|for|the)?$/i, "")}…`;
}

/**
 * Most-published OpenAlex topics over the last 30 days (works grouped by primary topic).
 * Cached for a day; returns [] when OpenAlex is unavailable so the UI can hide the section.
 */
export async function getTrendingTopics(): Promise<TrendingTopic[]> {
  const today = new Date();
  const from = new Date(today.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const params = new URLSearchParams({
    filter: `from_publication_date:${isoDate(from)},to_publication_date:${isoDate(today)}`,
    group_by: "primary_topic.id",
  });
  if (process.env.OPENALEX_MAILTO) params.set("mailto", process.env.OPENALEX_MAILTO);
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);

  try {
    const response = await fetch(`https://api.openalex.org/works?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
      next: { revalidate: 60 * 60 * 24 },
    });
    if (!response.ok) return [];
    const data = (await response.json()) as GroupByResponse;

    const seen = new Set<string>();
    const topics: TrendingTopic[] = [];
    for (const group of data.group_by ?? []) {
      const name = group.key_display_name?.trim();
      if (!name || !group.key || group.key === "unknown") continue;
      const label = shortTopicLabel(name);
      if (seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      topics.push({ label, query: name, works: group.count ?? 0 });
      if (topics.length === MAX_TOPICS) break;
    }
    return topics;
  } catch (error) {
    console.error("Trending topics unavailable:", (error as Error).message);
    return [];
  }
}
