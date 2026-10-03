"use client";

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { TrendingGroup } from "@/lib/academic/trending";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { requestHomeSearch } from "@/lib/home-events";
import { PauseIcon, PlayIcon } from "../icons";
import { cx } from "../ui";
import { useAutoAdvance } from "./use-auto-advance";

const C = DASHBOARD_COPY.trending;
const ROTATE_MS = 8000;

/**
 * Country tabs that rotate every 8 seconds (paused on hover, focus, a hidden tab, the pause button or
 * reduced motion), with the selected country's topics as pills that start a search.
 */
export function TrendingPanel({ groups }: { groups: TrendingGroup[] }) {
  const [active, setActive] = useState(0);
  const tabsRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const auto = useAutoAdvance(ROTATE_MS, () => select((active + 1) % groups.length, false), groups.length > 1);
  const group = groups[active] ?? groups[0];

  function select(index: number, focus: boolean) {
    setActive(index);
    const row = tabsRef.current;
    const tab = row?.children[index] as HTMLElement | undefined;
    if (row && tab) {
      // Scroll the chip row only (scrollIntoView would also move the page).
      const left = tab.offsetLeft - row.clientWidth / 2 + tab.offsetWidth / 2;
      row.scrollTo({ left, behavior: auto.available ? "smooth" : "auto" });
      if (focus) tab.focus();
    }
  }

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step) {
      e.preventDefault();
      select((active + step + groups.length) % groups.length, true);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      select(e.key === "Home" ? 0 : groups.length - 1, true);
    }
  }

  return (
    <div {...auto.pauseHandlers} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2">
        <div
          ref={tabsRef}
          role="tablist"
          aria-label={C.countriesLabel}
          onKeyDown={onTabKey}
          className="no-scrollbar relative -mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-1 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]"
        >
          {groups.map((g, i) => {
            const selected = i === active;
            return (
              <button
                key={g.code ?? "world"}
                type="button"
                role="tab"
                id={`${baseId}-tab-${i}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(i, false)}
                className={cx(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  selected ? "dash-icon font-semibold" : "text-muted hover:bg-sunken hover:text-ink",
                )}
              >
                {g.code && <span className="text-[0.625rem] font-bold tracking-wider opacity-70">{g.code}</span>}
                {g.name}
              </button>
            );
          })}
        </div>
        {auto.available && (
          <button
            type="button"
            onClick={auto.toggleUserPaused}
            aria-label={auto.userPaused ? C.resume : C.pause}
            title={auto.userPaused ? C.resume : C.pause}
            className="grid size-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-sunken hover:text-ink"
          >
            {auto.userPaused ? <PlayIcon className="size-3.5" /> : <PauseIcon className="size-3.5" />}
          </button>
        )}
      </div>

      <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
        {auto.available && (
          <div
            key={`${active}-${auto.cycle}`}
            className="dash-progress h-full rounded-full"
            style={{ animationDuration: `${ROTATE_MS}ms`, animationPlayState: auto.running ? "running" : "paused" } as CSSProperties}
          />
        )}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${active}`}
        className="mt-4 min-h-[8.5rem] flex-1"
      >
        <ul key={group.code ?? "world"} aria-label={C.topicsLabel(group.name)} className="flex flex-wrap gap-2">
          {group.topics.map((topic, i) => (
            <li key={topic.query} className="dash-pill" style={{ "--i": i } as CSSProperties}>
              <button
                type="button"
                onClick={() => requestHomeSearch(topic.query)}
                title={C.searchHint(topic.query, topic.works)}
                className="group inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-left text-sm text-ink shadow-[0_1px_0_var(--card-line)] transition-colors hover:border-line-strong hover:bg-sunken"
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
      </div>
    </div>
  );
}
