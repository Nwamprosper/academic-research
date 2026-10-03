"use client";

import { useEffect, useState } from "react";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import type { Deck, Slide } from "@/lib/presentation/schema";
import { ChevronDownIcon } from "./icons";
import { buttonClass, cx } from "./ui";

/** One slide drawn at 16:9 with the same layout as the PowerPoint file (accent bar, title, bullets). */
function SlideFace({ slide, index, total, deckTitle, large = false }: { slide: Slide; index: number; total: number; deckTitle: string; large?: boolean }) {
  const centred = slide.kind === "title" || slide.kind === "closing";
  return (
    <div
      className={cx(
        "relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-white shadow-soft",
        large ? "text-[clamp(0.55rem,1.6vw,1rem)]" : "text-[0.5rem]",
      )}
    >
      {centred ? (
        <>
          <div className="absolute inset-x-0 top-0 h-[6%] bg-accent" aria-hidden />
          <div className="flex h-full flex-col items-center justify-center px-[8%] text-center">
            <p className={cx("font-bold leading-tight text-ink", large ? "text-[2.2em]" : "text-[1.6em]")}>{slide.title}</p>
            {slide.subtitle && <p className="mt-[0.6em] text-[1.1em] text-muted">{slide.subtitle}</p>}
            {slide.bullets.length > 0 && (
              <div className="mt-[1.4em] space-y-[0.2em] text-[1em] text-ink">
                {slide.bullets.map((b) => (
                  <p key={b}>{b}</p>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="absolute inset-y-0 left-0 w-[2%] bg-accent" aria-hidden />
          <div className="flex h-full flex-col py-[5%] pl-[7%] pr-[6%]">
            <p className={cx("font-bold leading-tight text-ink", large ? "text-[1.6em]" : "text-[1.3em]")}>{slide.title}</p>
            <ul className="mt-[0.8em] list-disc space-y-[0.4em] pl-[1.2em] text-[1em] leading-snug text-ink marker:text-accent">
              {slide.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <p className="mt-auto flex justify-between text-[0.7em] text-faint">
              <span className="truncate">{deckTitle}</span>
              <span>
                {index + 1} / {total}
              </span>
            </p>
          </div>
        </>
      )}
    </div>
  );
}

/** Slide-by-slide viewer (previous / next, arrow keys) with an optional grid of every slide. */
export function PresentationPreview({ deck }: { deck: Deck }) {
  const [index, setIndex] = useState(0);
  const [grid, setGrid] = useState(false);
  const total = deck.slides.length;
  const slide = deck.slides[index];

  useEffect(() => {
    if (grid) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key === "ArrowRight") setIndex((i) => Math.min(total - 1, i + 1));
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [grid, total]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{PRESENTATION_COPY.slideCount(total)}</p>
        <button type="button" onClick={() => setGrid((g) => !g)} className="text-sm font-semibold text-accent hover:underline">
          {grid ? PRESENTATION_COPY.showOne : PRESENTATION_COPY.showAll}
        </button>
      </div>

      {grid ? (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {deck.slides.map((s, i) => (
            <li key={`${i}-${s.title}`}>
              <button
                type="button"
                onClick={() => {
                  setIndex(i);
                  setGrid(false);
                }}
                className="block w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                aria-label={PRESENTATION_COPY.slideOf(i + 1, total)}
              >
                <SlideFace slide={s} index={i} total={total} deckTitle={deck.title} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div>
          <div aria-live="polite" aria-label={PRESENTATION_COPY.slideOf(index + 1, total)}>
            <SlideFace slide={slide} index={index} total={total} deckTitle={deck.title} large />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              className={buttonClass("secondary", "sm")}
            >
              <ChevronDownIcon className="size-4 rotate-90" aria-hidden />
              {PRESENTATION_COPY.previous}
            </button>
            <span className="text-sm text-muted">{PRESENTATION_COPY.slideOf(index + 1, total)}</span>
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
              disabled={index === total - 1}
              className={buttonClass("secondary", "sm")}
            >
              {PRESENTATION_COPY.next}
              <ChevronDownIcon className="size-4 -rotate-90" aria-hidden />
            </button>
          </div>
          {slide.notes && (
            <div className="mt-4 rounded-xl bg-sunken px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{PRESENTATION_COPY.notes}</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">{slide.notes}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
