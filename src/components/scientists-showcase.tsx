"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import type { RecentPaper } from "@/lib/academic/recent-research";
import { SHOWCASE_COPY as C } from "@/lib/copy/auth-showcase";
import { scientistYear } from "@/lib/data/scientists";
import { createFeed, type FeedItem } from "@/lib/data/showcase-feed";
import { ExternalIcon } from "./icons";
import { cx } from "./ui";
import { useReducedMotion } from "./use-reduced-motion";

const SCROLL_PX_PER_SECOND = 16;
const FADE_MS = 400;
/** Items kept in the moving list; one is recycled from the top each time it scrolls out of view. */
const MOVING_ITEMS = 12;
/** Items shown at once with reduced motion, replaced by fresh ones every `STATIC_ROTATE_MS`. */
const STATIC_ITEMS = 6;
const STATIC_ROTATE_MS = 25_000;
/** Recent papers arriving this soon after load replace the whole list (behind a fade); later ones join off-screen. */
const EARLY_ARRIVAL_MS = 2_500;
const POOL_REFRESH_MS = 60 * 60 * 1000;

const badge = "inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold";

function formatDate(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function HistoricalCard({ item }: { item: Extract<FeedItem, { kind: "historical" }> }) {
  const { entry } = item;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className={cx(badge, "bg-sunken text-muted")}>{C.historical}</span>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">{scientistYear(entry)}</span>
      </div>
      <p className="mt-2 text-sm font-semibold leading-snug text-ink">{entry.name}</p>
      <p className="mt-0.5 text-xs text-muted">
        {entry.country}
        <span className="text-faint"> · </span>
        {entry.field}
      </p>
      <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink/80">{entry.discovery}</p>
    </>
  );
}

function RecentCard({ paper }: { paper: RecentPaper }) {
  const date = formatDate(paper.date);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className={cx(badge, "bg-accent-soft text-accent-ink")}>{C.recent}</span>
        <time dateTime={paper.date} title={C.published(date)} className="shrink-0 text-xs font-semibold tabular-nums text-muted">
          {date}
        </time>
      </div>
      <a
        href={paper.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group mt-2 block text-sm font-semibold leading-snug text-ink transition-colors hover:text-accent-ink"
      >
        {paper.title}
        <ExternalIcon className="ml-1 inline size-3.5 -translate-y-px text-faint group-hover:text-accent-ink" />
        <span className="sr-only"> {C.opensInNewTab}</span>
      </a>
      <p className="mt-0.5 text-xs text-muted">
        {paper.authors}
        <span className="text-faint"> · </span>
        {paper.country}
      </p>
      {(paper.field || paper.venue) && (
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink/80">
          {[paper.field, paper.venue].filter(Boolean).join(" · ")}
        </p>
      )}
    </>
  );
}

/**
 * Right-hand panel of the auth screen: an endless, slowly scrolling list mixing curated historical
 * discoveries with recent papers from OpenAlex. Pauses on hover or focus; with reduced motion the
 * list stands still and fades to new entries periodically.
 */
export function ScientistsShowcase({ seed }: { seed: number }) {
  const reducedMotion = useReducedMotion();
  const [initial] = useState(() => {
    const feed = createFeed(seed);
    return { feed, items: feed.take(MOVING_ITEMS) };
  });
  const feed = initial.feed;
  const [items, setItems] = useState<FeedItem[]>(initial.items);
  const [fading, setFading] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const offset = useRef(0);
  const pendingShift = useRef(0);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const paused = hovered || focused;

  function applyTransform() {
    if (listRef.current) listRef.current.style.transform = `translate3d(0, ${-offset.current}px, 0)`;
  }

  function replaceAll(count: number) {
    if (fadeTimer.current) clearTimeout(fadeTimer.current);
    setFading(true);
    fadeTimer.current = setTimeout(() => {
      offset.current = 0;
      pendingShift.current = 0;
      applyTransform();
      if (viewportRef.current) viewportRef.current.scrollTop = 0;
      setItems(feed.take(count));
      setFading(false);
    }, FADE_MS);
  }

  const replaceAllRef = useRef(replaceAll);
  const reducedMotionRef = useRef(reducedMotion);
  useEffect(() => {
    replaceAllRef.current = replaceAll;
    reducedMotionRef.current = reducedMotion;
  });

  useEffect(() => () => {
    if (fadeTimer.current) clearTimeout(fadeTimer.current);
  }, []);

  // Recent papers load after the page, so the auth form never waits for OpenAlex.
  useEffect(() => {
    const started = performance.now();
    let cancelled = false;
    let first = true;
    async function load() {
      try {
        const response = await fetch("/api/showcase/recent");
        if (!response.ok) return;
        const { papers } = (await response.json()) as { papers?: RecentPaper[] };
        if (cancelled || !papers?.length) return;
        feed.setRecent(papers);
        if (first && performance.now() - started < EARLY_ARRIVAL_MS) {
          replaceAllRef.current(reducedMotionRef.current ? STATIC_ITEMS : MOVING_ITEMS);
        } else if (first && viewportRef.current && listRef.current) {
          // Swap in mixed items below the visible area only.
          const bottom = offset.current + viewportRef.current.clientHeight;
          const children = [...listRef.current.children] as HTMLElement[];
          const visible = children.filter((li) => li.offsetTop < bottom).length;
          const fresh = feed.take(Math.max(0, children.length - visible));
          setItems((current) => [...current.slice(0, visible), ...fresh]);
        }
        first = false;
      } catch {
        // Historical entries only.
      }
    }
    load();
    const timer = setInterval(load, POOL_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [feed]);

  // Moving mode: scroll up; when the top card has fully left, recycle it and add a fresh one at the end.
  useEffect(() => {
    if (reducedMotion) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const list = listRef.current;
      if (!paused && !document.hidden && list && pendingShift.current === 0) {
        offset.current += (SCROLL_PX_PER_SECOND * dt) / 1000;
        const [first, second] = [list.children[0] as HTMLElement | undefined, list.children[1] as HTMLElement | undefined];
        const step = first && second ? second.offsetTop - first.offsetTop : 0;
        if (step > 0 && offset.current >= step) {
          pendingShift.current = step;
          const fresh = feed.next();
          setItems((current) => [...current.slice(1), fresh]);
        }
        applyTransform();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, reducedMotion, feed]);

  // Compensate for the removed top card before paint, so the loop has no visible jump.
  useLayoutEffect(() => {
    if (pendingShift.current === 0) return;
    offset.current = Math.max(0, offset.current - pendingShift.current);
    pendingShift.current = 0;
    applyTransform();
  }, [items]);

  // Reduced motion: a still list that fades to fresh entries.
  useEffect(() => {
    if (!reducedMotion) return;
    offset.current = 0;
    applyTransform();
    if (paused) return;
    const timer = setInterval(() => replaceAllRef.current(STATIC_ITEMS), STATIC_ROTATE_MS);
    return () => clearInterval(timer);
  }, [reducedMotion, paused]);

  function onBlur(e: FocusEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  }

  const shown = reducedMotion ? items.slice(0, STATIC_ITEMS) : items;

  return (
    <aside
      aria-label={C.title}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
      className="relative hidden h-dvh flex-1 overflow-hidden border-l border-line bg-sunken/60 md:sticky md:top-0 md:flex"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 size-96 rounded-full bg-accent/10 blur-3xl" />
      <div className="relative mx-auto flex w-full max-w-xl flex-col px-8 pb-8 pt-12 lg:px-12">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">{C.eyebrow}</p>
        <h2 className="mt-2 text-xl font-bold tracking-tight text-ink">{C.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{C.intro}</p>

        <div
          ref={viewportRef}
          role="region"
          aria-label={C.listLabel}
          className={cx(
            "relative mt-6 min-h-0 flex-1 [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem,black_calc(100%-3rem),transparent)]",
            reducedMotion ? "overflow-y-auto" : "overflow-hidden",
          )}
        >
          <ul
            ref={listRef}
            aria-live="off"
            className={cx("space-y-3 pb-3 pt-4 transition-opacity ease-out will-change-transform", fading ? "opacity-0" : "opacity-100")}
            style={{ transitionDuration: `${FADE_MS}ms` }}
          >
            {shown.map((item) => (
              <li key={item.key} className="rounded-2xl border border-line bg-surface p-4 shadow-soft">
                {item.kind === "historical" ? <HistoricalCard item={item} /> : <RecentCard paper={item.paper} />}
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-4 text-[0.6875rem] leading-relaxed text-faint">{C.footnote}</p>
      </div>
    </aside>
  );
}
