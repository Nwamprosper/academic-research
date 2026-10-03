"use client";

import { useRef, useState } from "react";
import type { DashboardPaper } from "@/lib/academic/recent-research";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { shortDate } from "@/lib/format";
import { requestHomeSearch } from "@/lib/home-events";
import { ChevronLeftIcon, ChevronRightIcon, ExternalIcon, PauseIcon, PlayIcon, SearchIcon } from "../icons";
import { useAutoAdvance } from "./use-auto-advance";

const C = DASHBOARD_COPY.emerging;
const ADVANCE_MS = 7000;

/**
 * Horizontally snapping list of paper cards (one per view on phones, two from `sm`). Advances every 7 seconds
 * unless hovered, focused, paused or under reduced motion; previous / next always work and wrap around.
 * Titles, journals and dates are OpenAlex metadata as published.
 */
export function EmergingCarousel({ papers }: { papers: DashboardPaper[] }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const auto = useAutoAdvance(ADVANCE_MS, () => go(1), papers.length > 1);

  function slideWidth() {
    const [first, second] = Array.from(trackRef.current?.children ?? []) as HTMLElement[];
    if (!first) return 1;
    return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
  }

  function lastStart() {
    const track = trackRef.current;
    if (!track) return 0;
    return Math.max(0, Math.round((track.scrollWidth - track.clientWidth) / slideWidth()));
  }

  function go(step: number) {
    const track = trackRef.current;
    if (!track) return;
    const max = lastStart();
    let next = index + step;
    if (next > max) next = 0;
    if (next < 0) next = max;
    track.scrollTo({ left: next * slideWidth(), behavior: auto.available ? "smooth" : "auto" });
    setIndex(next);
  }

  function onScroll() {
    const track = trackRef.current;
    if (track) setIndex(Math.round(track.scrollLeft / slideWidth()));
  }

  return (
    <div
      {...auto.pauseHandlers}
      role="region"
      aria-roledescription="carousel"
      aria-label={C.title}
      className="flex min-h-0 flex-1 flex-col"
    >
      <ul
        ref={trackRef}
        onScroll={onScroll}
        className="no-scrollbar relative -mx-1 flex flex-1 snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-1 pb-1 motion-reduce:scroll-auto"
      >
        {papers.map((paper, i) => (
          <li
            key={paper.id}
            aria-roledescription="slide"
            aria-label={C.position(i + 1, papers.length)}
            className="relative flex w-full shrink-0 snap-start flex-col rounded-xl border border-line bg-surface p-4 sm:w-[calc(50%-0.5rem)]"
          >
            <p className="dash-tone-text truncate text-xs font-semibold">{paper.venue ?? C.source}</p>
            <a
              href={paper.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 line-clamp-3 text-sm font-semibold leading-snug text-ink underline-offset-2 hover:underline"
            >
              {paper.title}
              <span className="sr-only"> ({C.openPaper})</span>
            </a>
            <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-3 text-xs text-muted">
              <time dateTime={paper.date}>{shortDate(paper.date)}</time>
              {paper.openAccess && (
                <span className="rounded-full bg-oa-bg px-2 py-0.5 text-[0.6875rem] font-semibold text-oa">{C.openAccess}</span>
              )}
              <span className="ml-auto flex items-center gap-1">
                {paper.topic && (
                  <button
                    type="button"
                    onClick={() => requestHomeSearch(paper.topic!)}
                    title={`${C.searchTopic}: ${paper.topic}`}
                    aria-label={`${C.searchTopic}: ${paper.topic}`}
                    className="grid size-7 place-items-center rounded-full text-faint transition-colors hover:bg-sunken hover:text-ink"
                  >
                    <SearchIcon className="size-3.5" />
                  </button>
                )}
                <a
                  href={paper.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  tabIndex={-1}
                  aria-hidden="true"
                  className="grid size-7 place-items-center rounded-full text-faint transition-colors hover:bg-sunken hover:text-ink"
                >
                  <ExternalIcon className="size-3.5" />
                </a>
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center gap-1">
        <p className="mr-auto text-xs tabular-nums text-faint">
          {C.position(Math.min(index + 1, papers.length), papers.length)} · {C.source}
        </p>
        {auto.available && (
          <button
            type="button"
            onClick={auto.toggleUserPaused}
            aria-label={auto.userPaused ? DASHBOARD_COPY.trending.resume : DASHBOARD_COPY.trending.pause}
            title={auto.userPaused ? DASHBOARD_COPY.trending.resume : DASHBOARD_COPY.trending.pause}
            className="grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-sunken hover:text-ink"
          >
            {auto.userPaused ? <PlayIcon className="size-3.5" /> : <PauseIcon className="size-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label={C.previous}
          className="grid size-8 place-items-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label={C.next}
          className="grid size-8 place-items-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}
