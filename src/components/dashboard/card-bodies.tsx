import Link from "next/link";
import type { DashboardPaper } from "@/lib/academic/recent-research";
import type { TrendingGroup } from "@/lib/academic/trending";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import type { PopularResult } from "@/lib/dashboard/popular";
import { relativeShare } from "@/lib/dashboard/popular";
import type { SinceVisitResult } from "@/lib/dashboard/data";
import { SINCE_VISIT_MAX_DAYS } from "@/lib/dashboard/since-visit";
import { shortDate } from "@/lib/format";
import { ArrowRightIcon } from "../icons";
import { CardMessage } from "./dashboard-card";
import { EmergingCarousel } from "./emerging-carousel";
import { TopicSearchButton } from "./topic-search-button";
import { TrendingPanel } from "./trending-panel";

export async function TrendingBody({ data }: { data: Promise<TrendingGroup[]> }) {
  const groups = await data;
  if (groups.length === 0) return <CardMessage>{DASHBOARD_COPY.trending.empty}</CardMessage>;
  return <TrendingPanel groups={groups} />;
}

export async function EmergingBody({ data }: { data: Promise<DashboardPaper[]> }) {
  const papers = await data;
  if (papers.length === 0) return <CardMessage>{DASHBOARD_COPY.emerging.empty}</CardMessage>;
  return <EmergingCarousel papers={papers} />;
}

const POPULAR_COPY = DASHBOARD_COPY.popular;
const SOURCE_LABEL = {
  platform: [POPULAR_COPY.platformLabel, POPULAR_COPY.platformHint],
  own: [POPULAR_COPY.ownLabel, POPULAR_COPY.ownHint],
  trending: [POPULAR_COPY.trendingLabel, POPULAR_COPY.trendingHint],
} as const;

export async function PopularBody({ data }: { data: Promise<PopularResult | null> }) {
  const result = await data;
  if (!result) return <CardMessage>{POPULAR_COPY.empty}</CardMessage>;
  const [label, hint] = SOURCE_LABEL[result.source];
  const top = result.items[0]?.score ?? 0;
  return (
    <div className="dash-fade flex flex-1 flex-col">
      <p className="text-xs text-muted" title={hint}>
        <span className="dash-icon rounded-full px-2 py-0.5 font-semibold">{label}</span>
        <span className="sr-only">. {hint}</span>
      </p>
      <ol className="mt-3 space-y-1">
        {result.items.slice(0, 6).map((item, i) => {
          const share = relativeShare(item.score, top);
          return (
            <li key={item.query}>
              <TopicSearchButton
                query={item.query}
                className="group relative flex w-full items-center gap-3 overflow-hidden rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-sunken/70"
              >
                <span
                  aria-hidden="true"
                  className="dash-bar absolute inset-y-1 left-0 rounded-md opacity-70"
                  style={{ width: `${share}%` }}
                />
                <span className="dash-tone-text relative w-4 shrink-0 text-xs font-bold tabular-nums">
                  <span className="sr-only">{POPULAR_COPY.rank(i + 1)}: </span>
                  {i + 1}
                </span>
                <span className="relative min-w-0 flex-1 truncate text-sm font-medium text-ink">{item.label}</span>
                <span className="sr-only">. {POPULAR_COPY.relative(share)}</span>
                <ArrowRightIcon className="relative size-3.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              </TopicSearchButton>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const SINCE_COPY = DASHBOARD_COPY.sinceVisit;
const MAX_PAPERS_SHOWN = 4;

export async function SinceVisitBody({ data }: { data: Promise<SinceVisitResult> }) {
  const result = await data;
  if (result.state === "first-visit") return <CardMessage>{SINCE_COPY.firstVisit}</CardMessage>;
  if (result.state === "no-topics") return <CardMessage>{SINCE_COPY.noTopics}</CardMessage>;
  if (result.state === "unavailable") return <CardMessage>{DASHBOARD_COPY.unavailable}</CardMessage>;
  if (result.total === 0) return <CardMessage>{SINCE_COPY.none}</CardMessage>;

  const lead = result.groups[0];
  const shown = result.groups
    .flatMap((group) => group.papers.slice(0, 2).map((paper) => ({ paper, group })))
    .slice(0, MAX_PAPERS_SHOWN);

  return (
    <div className="dash-fade flex flex-1 flex-col">
      <div className="flex items-end gap-3">
        <p className="dash-tone-text text-4xl font-bold leading-none tracking-tight tabular-nums">
          {result.total.toLocaleString("en-GB")}
        </p>
        <div className="min-w-0 pb-0.5">
          <p className="text-sm font-semibold text-ink">{SINCE_COPY.totalLabel(result.total)}</p>
          <p className="text-xs text-muted">
            {result.capped ? SINCE_COPY.sinceCapped(SINCE_VISIT_MAX_DAYS) : SINCE_COPY.since(shortDate(result.since))}
          </p>
        </div>
      </div>

      <Link
        href={`/projects/${lead.projectId}`}
        className="group mt-4 flex items-center gap-2 rounded-lg bg-sunken/60 px-3 py-2 text-sm text-ink transition-colors hover:bg-sunken"
      >
        <span className="min-w-0 flex-1 truncate">{SINCE_COPY.headline(lead.count, lead.topic)}</span>
        <ArrowRightIcon className="size-3.5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
        <span className="sr-only">{SINCE_COPY.openProject(lead.topic)}</span>
      </Link>

      <ul className="mt-3 space-y-3">
        {shown.map(({ paper, group }) => (
          <li key={`${group.projectId}-${paper.id}`} className="min-w-0">
            <a
              href={paper.url}
              target="_blank"
              rel="noopener noreferrer"
              className="line-clamp-2 text-sm font-medium leading-snug text-ink underline-offset-2 hover:underline"
            >
              {paper.title}
              <span className="sr-only"> ({SINCE_COPY.openPaper})</span>
            </a>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
              <span className="truncate">{group.topic}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={paper.date}>{shortDate(paper.date)}</time>
              {paper.openAccess && (
                <span className="rounded-full bg-oa-bg px-1.5 text-[0.6875rem] font-semibold text-oa">
                  {DASHBOARD_COPY.emerging.openAccess}
                </span>
              )}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
