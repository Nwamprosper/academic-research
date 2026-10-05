"use client";

import { useId, useState } from "react";
import type { DashboardPaper } from "@/lib/academic/recent-research";
import type { TrendingGroup } from "@/lib/academic/trending";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { shortDate } from "@/lib/format";
import { requestHomeSearch } from "@/lib/home-events";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "../icons";
import { TabSwitch } from "./card-tabs";

const C = DASHBOARD_COPY.discover;
const E = DASHBOARD_COPY.emerging;
const PER_PAGE = 2;

/** Discover: well-cited new papers (Emerging) or the most-published topics by country (Trending). */
export function DiscoverPanel({ headingId, papers, groups }: { headingId: string; papers: DashboardPaper[]; groups: TrendingGroup[] }) {
  const [tab, setTab] = useState<string>(papers.length > 0 || groups.length === 0 ? "emerging" : "trending");
  const [page, setPage] = useState(0);
  const [country, setCountry] = useState(0);
  const baseId = useId();
  const idFor = (id: string) => ({ tab: `${baseId}-tab-${id}`, panel: `${baseId}-panel-${id}` });
  const pages = Math.max(1, Math.ceil(papers.length / PER_PAGE));
  const shown = papers.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const group = groups[country] ?? groups[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold leading-snug text-ink">
          {C.title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <TabSwitch
            tabs={[
              { id: "emerging", label: C.emerging },
              { id: "trending", label: C.trending },
            ]}
            active={tab}
            onChange={setTab}
            label={C.tabsLabel}
            idFor={idFor}
          />
          {tab === "trending" && groups.length > 0 && (
            <div className="relative">
              <label htmlFor={`${baseId}-country`} className="sr-only">
                {C.countryLabel}
              </label>
              <select
                id={`${baseId}-country`}
                value={country}
                onChange={(e) => setCountry(Number(e.target.value))}
                className="h-8 cursor-pointer appearance-none rounded-full border border-line bg-surface pl-3 pr-8 text-xs font-semibold text-ink transition-colors hover:border-line-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {groups.map((g, i) => (
                  <option key={g.code ?? "world"} value={i}>
                    {g.name}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
            </div>
          )}
        </div>
      </div>

      <div id={idFor("emerging").panel} role="tabpanel" aria-labelledby={idFor("emerging").tab} hidden={tab !== "emerging"} className="mt-3 flex flex-1 flex-col sm:mt-4">
        {papers.length === 0 ? (
          <p className="my-auto py-4 text-sm text-muted">{E.empty}</p>
        ) : (
          <>
            <p className="hidden text-xs text-muted sm:block">{C.emergingHint}</p>
            <ul key={page} className="dash-fade grid gap-2.5 sm:mt-3 sm:grid-cols-2 sm:gap-3">
              {shown.map((paper) => (
                <li key={paper.id} className="flex flex-col rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-line-strong sm:p-4">
                  <p className="truncate text-xs font-semibold text-accent-ink">{paper.venue ?? E.source}</p>
                  <a
                    href={paper.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-ink underline-offset-2 hover:underline"
                  >
                    {paper.title}
                    <span className="sr-only"> ({E.openPaper})</span>
                  </a>
                  <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 text-xs text-muted sm:pt-3">
                    <time dateTime={paper.date}>{shortDate(paper.date)}</time>
                    {paper.openAccess && <span className="rounded-full bg-oa-bg px-2 py-0.5 text-[0.6875rem] font-semibold text-oa">{E.openAccess}</span>}
                    {paper.topic && (
                      <button
                        type="button"
                        onClick={() => requestHomeSearch(paper.topic!)}
                        title={E.searchTopic}
                        className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold text-accent-ink transition-colors hover:bg-accent-soft"
                      >
                        <SearchIcon className="size-3.5" />
                        <span className="sr-only sm:not-sr-only">{E.searchTopic}</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <div className="mt-3 flex items-center justify-end gap-1">
                <span className="mr-auto text-xs tabular-nums text-faint">
                  {page + 1} / {pages}
                  <span className="hidden sm:inline"> · {E.source}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => (p - 1 + pages) % pages)}
                  aria-label={E.previous}
                  title={E.previous}
                  className="grid size-8 place-items-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  <ChevronLeftIcon className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => (p + 1) % pages)}
                  aria-label={E.next}
                  title={E.next}
                  className="grid size-8 place-items-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  <ChevronRightIcon className="size-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <div id={idFor("trending").panel} role="tabpanel" aria-labelledby={idFor("trending").tab} hidden={tab !== "trending"} className="mt-3 flex flex-1 flex-col sm:mt-4">
        {!group ? (
          <p className="my-auto py-4 text-sm text-muted">{DASHBOARD_COPY.trending.empty}</p>
        ) : (
          <>
            <p className="hidden text-xs text-muted sm:block">{C.trendingHint(group.name)}</p>
            <ul key={group.code ?? "world"} aria-label={DASHBOARD_COPY.trending.topicsLabel(group.name)} className="dash-fade flex flex-wrap gap-2 sm:mt-3">
              {group.topics.map((topic, i) => (
                <li key={topic.query} className={i >= 5 ? "hidden sm:block" : undefined}>
                  <button
                    type="button"
                    onClick={() => requestHomeSearch(topic.query)}
                    title={DASHBOARD_COPY.trending.searchHint(topic.query, topic.works)}
                    className="group inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-left text-sm text-ink transition hover:border-accent/50 hover:bg-accent-soft active:scale-[0.97] motion-reduce:active:scale-100"
                  >
                    <span className="truncate">{topic.label}</span>
                    <span className="shrink-0 text-xs tabular-nums text-faint group-hover:text-muted">
                      {topic.works.toLocaleString("en-GB")}
                      <span className="sr-only"> papers</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
