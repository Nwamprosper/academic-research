"use client";

import { useEffect, useRef, useState, type FocusEvent } from "react";
import type { TrendingGroup } from "@/lib/academic/trending";
import { TRENDING_COPY as C } from "@/lib/copy/trending";
import { TrendingIcon } from "./icons";
import { cx } from "./ui";
import { useReducedMotion } from "./use-reduced-motion";

const SCROLL_PX_PER_SECOND = 28;

function Groups({ groups, onPick, copy = false }: { groups: TrendingGroup[]; onPick: (query: string) => void; copy?: boolean }) {
  return (
    <ul
      aria-hidden={copy || undefined}
      inert={copy || undefined}
      className="flex shrink-0 items-center gap-8 pr-8"
    >
      {groups.map((group) => (
        <li key={group.code ?? "global"} className="flex shrink-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-ink">
            <span className="rounded-md bg-sunken px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-muted">
              {group.code ?? C.worldwideBadge}
            </span>
            {group.name}
          </span>
          <ul aria-label={C.groupLabel(group.name, group.code)} className="flex items-center gap-1.5">
            {group.topics.map((topic) => (
              <li key={topic.query}>
                <button
                  type="button"
                  onClick={() => onPick(topic.query)}
                  title={C.hint(topic.query, topic.works, group.name, group.code)}
                  className="whitespace-nowrap rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  {topic.label}
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/**
 * All country groups in one continuous, looping row (the track is duplicated so the loop never jumps).
 * Pauses on hover or focus; with reduced motion it is a still, horizontally scrollable row.
 */
export function TrendingMarquee({ groups, onPick }: { groups: TrendingGroup[]; onPick: (query: string) => void }) {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [overflowing, setOverflowing] = useState(true);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLDivElement>(null);
  const offset = useRef(0);

  const moving = !reducedMotion && overflowing;
  const paused = hovered || focused;

  function apply() {
    if (trackRef.current) trackRef.current.style.transform = `translate3d(${-offset.current}px, 0, 0)`;
  }

  useEffect(() => {
    const viewport = viewportRef.current;
    const first = firstRef.current;
    if (!viewport || !first) return;
    const measure = () => setOverflowing(first.offsetWidth > viewport.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(first);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!moving) {
      offset.current = 0;
      apply();
      return;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const width = firstRef.current?.offsetWidth ?? 0;
      if (!paused && !document.hidden && width > 0) {
        offset.current = (offset.current + (SCROLL_PX_PER_SECOND * dt) / 1000) % width;
        apply();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving, paused]);

  // Keyboard focus: undo the browser's own scroll of the clipped row and bring the chip into view.
  function onFocus(e: FocusEvent<HTMLElement>) {
    setFocused(true);
    const viewport = viewportRef.current;
    const target = e.target as HTMLElement;
    if (!moving || !viewport || !trackRef.current?.contains(target)) return;
    viewport.scrollLeft = 0;
    requestAnimationFrame(() => (viewport.scrollLeft = 0));
    const left = target.getBoundingClientRect().left - trackRef.current.getBoundingClientRect().left;
    const right = left + target.offsetWidth;
    if (left < offset.current + 24 || right > offset.current + viewport.clientWidth - 24) {
      offset.current = Math.max(0, left - 48);
      apply();
    }
  }

  function onBlur(e: FocusEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  }

  return (
    <section
      aria-label={C.regionLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <p className="flex items-center justify-center gap-1.5 text-xs" title={C.scope}>
        <TrendingIcon className="size-3.5 text-accent-ink" strokeWidth={2.2} />
        <span className="font-semibold text-accent-ink">{C.label}</span>
        <span className="sr-only">. {C.scope}</span>
      </p>
      <div
        ref={viewportRef}
        className={cx(
          "mt-2.5 py-0.5",
          moving
            ? "overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]"
            : "overflow-x-auto [scrollbar-width:thin]",
        )}
      >
        <div ref={trackRef} className="flex w-max will-change-transform">
          <div ref={firstRef} className="flex shrink-0">
            <Groups groups={groups} onPick={onPick} />
          </div>
          {moving && <Groups groups={groups} onPick={onPick} copy />}
        </div>
      </div>
    </section>
  );
}
