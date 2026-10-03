import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { openAlexFetch } from "@/lib/academic/openalex-fetch";
import { toDashboardPaper, type DashboardPaper } from "@/lib/academic/recent-research";
import { getTrendingTopics } from "@/lib/academic/trending";
import { db } from "@/lib/db";
import { relativeTime } from "@/lib/format";
import { HOME_COPY } from "@/lib/copy";
import { GUIDED_WORK_TYPES } from "@/lib/work-types";
import {
  choosePopular,
  MIN_DISTINCT_USERS,
  POPULAR_WINDOW_DAYS,
  rankOwnTopics,
  rankPlatformTopics,
  type PopularResult,
  type PopularRow,
} from "./popular";
import { buildSinceVisitParams, pickSinceVisitTopics, SINCE_VISIT_PAPERS, sinceVisitFrom } from "./since-visit";
import { applyVisitUpdate, planVisitUpdate, type VisitState } from "./visits";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Platform-wide popular topics change slowly and contain no personal data, so they are shared for 15 minutes. */
const POPULAR_REVALIDATE_SECONDS = 900;
/** New-paper lookups per topic and day; short, so a fresh visit sees today's additions. */
const SINCE_VISIT_REVALIDATE_SECONDS = 600;
export const RECENT_LIMIT = 6;

/**
 * Records a page load (at most one write per 10 minutes; see `planVisitUpdate`) and returns the state after
 * it. Cached per request so the layout and the home page share one read and one write. The update is
 * conditional on the value read, so two concurrent requests cannot both move `lastVisitAt`.
 */
export const touchLastSeen = cache(async (userId: string): Promise<VisitState | null> => {
  const row = await db.user.findUnique({ where: { id: userId }, select: { lastSeenAt: true, lastVisitAt: true } });
  if (!row) return null;
  const update = planVisitUpdate(row, new Date());
  if (!update) return row;
  const { count } = await db.user.updateMany({ where: { id: userId, lastSeenAt: row.lastSeenAt }, data: update });
  if (count === 0) {
    return db.user.findUnique({ where: { id: userId }, select: { lastSeenAt: true, lastVisitAt: true } });
  }
  return applyVisitUpdate(row, update);
});

const recentSelect = {
  id: true,
  title: true,
  topic: true,
  topicKey: true,
  projectType: true,
  updatedAt: true,
  pinnedAt: true,
  hiddenAt: true,
  _count: { select: { savedPapers: true } },
} as const;

export type DashboardProject = {
  id: string;
  title: string;
  topic: string;
  topicKey: string;
  projectType: string;
  updatedAt: Date;
  pinnedAt: Date | null;
  hiddenAt: Date | null;
  sources: string;
  when: string;
};

/** Recent projects by activity plus pinned ones (listed first by the client), with preformatted labels. */
export const getRecentProjects = cache(async (userId: string) => {
  const [recent, pinned] = await Promise.all([
    db.project.findMany({ where: { userId, hiddenAt: null }, orderBy: { updatedAt: "desc" }, take: RECENT_LIMIT, select: recentSelect }),
    db.project.findMany({
      where: { userId, hiddenAt: null, pinnedAt: { not: null } },
      orderBy: { pinnedAt: "desc" },
      take: RECENT_LIMIT,
      select: recentSelect,
    }),
  ]);
  const now = new Date();
  const label = ({ _count, ...project }: (typeof recent)[number]): DashboardProject => ({
    ...project,
    sources: HOME_COPY.recentSources(_count.savedPapers),
    when: relativeTime(project.updatedAt, now),
  });
  return {
    byActivity: recent.map(label),
    listed: [...pinned, ...recent.filter((p) => !p.pinnedAt)].map(label),
  };
});

/** Aggregated counts only: user ids never leave the database, and the threshold is applied in SQL too. */
const platformPopular = unstable_cache(
  async (): Promise<PopularRow[]> => {
    const since = new Date(Date.now() - POPULAR_WINDOW_DAYS * DAY_MS);
    return db.$queryRaw<PopularRow[]>`
      SELECT key, COUNT(DISTINCT "userId")::int AS users, COUNT(*)::int AS searches,
        mode() WITHIN GROUP (ORDER BY spelling) AS label
      FROM (
        SELECT lower(regexp_replace(regexp_replace(btrim(query), '\\s+', ' ', 'g'), '[\\s.?!,;:]+$', '')) AS key,
          regexp_replace(regexp_replace(btrim(query), '\\s+', ' ', 'g'), '[\\s.?!,;:]+$', '') AS spelling,
          "userId"
        FROM "Search"
        WHERE "createdAt" >= ${since}
      ) s
      WHERE length(key) >= 3
      GROUP BY key
      HAVING COUNT(DISTINCT "userId") >= ${MIN_DISTINCT_USERS}
      ORDER BY users DESC, searches DESC
      LIMIT 40`;
  },
  ["dashboard-popular-topics-v2"],
  { revalidate: POPULAR_REVALIDATE_SECONDS },
);

async function ownTopics(userId: string) {
  const since = new Date(Date.now() - 90 * DAY_MS);
  const rows = await db.search.groupBy({
    by: ["query"],
    where: { userId, createdAt: { gte: since } },
    _count: { _all: true },
    orderBy: { _count: { query: "desc" } },
    take: 40,
  });
  return rankOwnTopics(rows.map((row) => ({ key: row.query, label: row.query, searches: row._count._all })));
}

/** Platform topics (privacy threshold applied), else the user's own, else trending; null when every source failed. */
export async function getPopularTopics(userId: string | null): Promise<PopularResult | null> {
  const [platform, own, trending] = await Promise.all([
    platformPopular().then((rows) => rankPlatformTopics(rows)).catch((error) => {
      console.error("Popular topics unavailable:", (error as Error).message);
      return [];
    }),
    userId ? ownTopics(userId).catch(() => []) : Promise.resolve(null),
    getTrendingTopics().then((topics) => topics.map((t) => ({ label: t.label, query: t.query, score: t.works }))),
  ]);
  const result = choosePopular({ platform, own, trending });
  return result.items.length > 0 ? result : null;
}

export type SinceVisitGroup = { projectId: string; topic: string; count: number; papers: DashboardPaper[] };
export type SinceVisitResult =
  | { state: "first-visit" }
  | { state: "no-topics" }
  | { state: "unavailable" }
  | { state: "ready"; since: Date; capped: boolean; total: number; groups: SinceVisitGroup[] };

async function fetchSinceVisit(topic: string, from: Date, now: Date) {
  const params = buildSinceVisitParams(topic, from, now, {
    perPage: SINCE_VISIT_PAPERS,
    mailto: process.env.OPENALEX_MAILTO,
    apiKey: process.env.OPENALEX_API_KEY,
  });
  const response = await openAlexFetch(`https://api.openalex.org/works?${params}`, {
    timeoutMs: 8_000,
    next: { revalidate: SINCE_VISIT_REVALIDATE_SECONDS },
  });
  if (!response.ok) throw new Error(`OpenAlex ${response.status}`);
  const data = (await response.json()) as { meta?: { count?: number }; results?: Parameters<typeof toDashboardPaper>[0][] };
  const papers = (data.results ?? []).map(toDashboardPaper).filter((p): p is DashboardPaper => p !== null);
  return { count: data.meta?.count ?? papers.length, papers };
}

/**
 * New papers on the user's three most recent topics published since the previous visit. The lookup is
 * keyed by topic and day (public data), so it is cached briefly and shared; the visit state is never cached.
 */
export async function getNewSinceVisit(userId: string): Promise<SinceVisitResult> {
  const [visit, projects] = await Promise.all([
    touchLastSeen(userId),
    db.project.findMany({
      where: { userId, hiddenAt: null, projectType: { notIn: [...GUIDED_WORK_TYPES] } },
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: { id: true, topic: true, topicKey: true },
    }),
  ]);
  if (!visit?.lastVisitAt) return { state: "first-visit" };
  const topics = pickSinceVisitTopics(projects);
  if (topics.length === 0) return { state: "no-topics" };

  const now = new Date();
  const { from, capped } = sinceVisitFrom(visit.lastVisitAt, now);
  const settled = await Promise.allSettled(topics.map((p) => fetchSinceVisit(p.topic, from, now)));
  const groups: SinceVisitGroup[] = [];
  settled.forEach((result, i) => {
    if (result.status === "fulfilled") groups.push({ projectId: topics[i].id, topic: topics[i].topic, ...result.value });
    else console.error("New papers since last visit unavailable:", (result.reason as Error)?.message);
  });
  if (groups.length === 0) return { state: "unavailable" };
  groups.sort((a, b) => b.count - a.count);
  // OpenAlex sometimes holds the same article twice (preprint and version of record); show each title once.
  const seen = new Set<string>();
  for (const group of groups) {
    group.papers = group.papers.filter((paper) => {
      const key = paper.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return !seen.has(key) && Boolean(seen.add(key));
    });
  }
  return { state: "ready", since: from, capped, total: groups.reduce((sum, g) => sum + g.count, 0), groups };
}
