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
import { DiscoverPanel } from "./discover-panel";
import { TopicSearchButton } from "./topic-search-button";

/** Discover card: each source can fail on its own without hiding the other tab. */
export async function DiscoverBody({ headingId, emerging, trending }: { headingId: string; emerging: Promise<DashboardPaper[]>; trending: Promise<TrendingGroup[]> }) {
  const [papers, groups] = await Promise.all([emerging.catch(() => []), trending.catch(() => [])]);
  return <DiscoverPanel headingId={headingId} papers={papers} groups={groups} />;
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
      <ol className="mt-2 space-y-0.5 sm:mt-3 sm:space-y-1">
        {result.items.slice(0, 6).map((item, i) => {
          const share = relativeShare(item.score, top);
          return (
            <li key={item.query} className={i >= 3 ? "hidden sm:block" : undefined}>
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
const SINCE_CARD = DASHBOARD_COPY.sinceVisitCard;
const MAX_PAPERS_SHOWN = 2;

/** The card header's count link ("3 new papers"); nothing until there are new papers. */
export async function SinceVisitCount({ data }: { data: Promise<SinceVisitResult> }) {
  const result = await data;
  if (result.state !== "ready" || result.total === 0) return null;
  return (
    <Link href={`/projects/${result.groups[0].projectId}`} className="shrink-0 pt-0.5 text-sm font-semibold text-accent-ink underline-offset-2 hover:underline">
      {SINCE_CARD.count(result.total)}
    </Link>
  );
}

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
      <p className="hidden text-xs text-muted sm:block">{result.capped ? SINCE_COPY.sinceCapped(SINCE_VISIT_MAX_DAYS) : SINCE_COPY.since(shortDate(result.since))}</p>
      <ul className="divide-y divide-line sm:mt-2">
        {shown.map(({ paper, group }, i) => (
          <li key={`${group.projectId}-${paper.id}`} className={i > 0 ? "hidden min-w-0 py-3 sm:block" : "min-w-0 py-2 sm:py-3"}>
            <a
              href={paper.url}
              target="_blank"
              rel="noopener noreferrer"
              className="line-clamp-2 text-sm font-semibold leading-snug text-ink underline-offset-2 hover:underline"
            >
              {paper.title}
              <span className="sr-only"> ({SINCE_COPY.openPaper})</span>
            </a>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
              <time dateTime={paper.date}>{shortDate(paper.date)}</time>
              {paper.openAccess && (
                <span className="rounded-full bg-oa-bg px-1.5 text-[0.6875rem] font-semibold text-oa">{DASHBOARD_COPY.emerging.openAccess}</span>
              )}
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden truncate sm:inline">{group.topic}</span>
            </p>
          </li>
        ))}
      </ul>
      <Link
        href={`/projects/${lead.projectId}`}
        className="group mt-auto inline-flex items-center gap-1 self-start pt-2 text-sm font-semibold text-accent-ink underline-offset-2 hover:underline"
      >
        {SINCE_CARD.viewAll(result.total)}
        <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        <span className="sr-only">: {SINCE_COPY.openProject(lead.topic)}</span>
      </Link>
    </div>
  );
}
