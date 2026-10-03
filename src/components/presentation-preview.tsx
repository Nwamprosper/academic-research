"use client";

import { useEffect, useState } from "react";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { DEFAULT_SLIDE_STYLE, type Deck, type Slide } from "@/lib/presentation/schema";
import { SLIDE_THEMES, slidePlaces, type SlidePlace, type SlideTheme } from "@/lib/presentation/theme";
import { ChevronDownIcon } from "./icons";
import { buttonClass, cx } from "./ui";

const hex = (c: string) => `#${c}`;

/** One slide drawn at 16:9 with the same layout and style (Ink or Studio) as the PowerPoint file. */
function SlideFace({
  slide,
  index,
  total,
  deckTitle,
  theme,
  place,
  studio,
  large = false,
}: {
  slide: Slide;
  index: number;
  total: number;
  deckTitle: string;
  theme: SlideTheme;
  place: SlidePlace;
  studio: boolean;
  large?: boolean;
}) {
  const cover = slide.kind === "title" || slide.kind === "closing";
  const panel = studio && place.opensPart;
  return (
    <div
      className={cx(
        "relative aspect-video w-full overflow-hidden rounded-xl border border-line shadow-soft",
        large ? "text-[clamp(0.55rem,1.6vw,1rem)]" : "text-[0.5rem]",
      )}
      style={{ background: cover ? hex(theme.coverBg) : "#FFFFFF", fontFamily: `${theme.font}, Arial, sans-serif` }}
    >
      {cover ? (
        <>
          {studio &&
            theme.tones.map((tone, i) => (
              <span
                key={tone}
                aria-hidden
                className="absolute rounded-full"
                style={{
                  background: hex(tone),
                  opacity: 0.85,
                  width: `${((3.4 - i * 0.5) / 13.333) * 100}%`,
                  aspectRatio: "1",
                  left: `${((13.333 - 4.4 + i * 0.75) / 13.333) * 100}%`,
                  top: `${((-0.9 + i * 1.55) / 7.5) * 100}%`,
                }}
              />
            ))}
          <div className={cx("relative flex h-full flex-col justify-center px-[5.25%]", studio && "pr-[30%]")}>
            <p className={cx("font-bold leading-tight", large ? "text-[2.4em]" : "text-[1.7em]")} style={{ color: hex(theme.coverInk) }}>
              {slide.title}
            </p>
            {slide.subtitle && (
              <p className="mt-[0.5em] text-[1.15em]" style={{ color: hex(theme.coverMuted) }}>
                {slide.subtitle}
              </p>
            )}
            {!studio && <span aria-hidden className="mt-[1em] block h-[0.3em] w-[12%]" style={{ background: hex(theme.coverInk) }} />}
            {slide.bullets.length > 0 && (
              <div className="mt-[1.2em] space-y-[0.2em] text-[1em]" style={{ color: hex(theme.coverInk) }}>
                {slide.bullets.map((b) => (
                  <p key={b}>{b}</p>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {panel && (
            <div aria-hidden className="absolute inset-y-0 left-0 w-[23%] overflow-hidden" style={{ background: hex(place.tone) }}>
              <span className="absolute left-[14%] top-[8%] text-[4em] font-bold leading-none text-white">{String(place.part).padStart(2, "0")}</span>
              <span className="absolute -bottom-[25%] -left-[30%] aspect-square w-[110%] rounded-full bg-white/15" />
            </div>
          )}
          {studio && !panel && (
            <>
              <div aria-hidden className="absolute inset-x-0 top-0 h-[2.4%]" style={{ background: hex(place.tone) }} />
              <span aria-hidden className="absolute right-[5.25%] top-[6.7%] aspect-square w-[6%] rounded-full" style={{ background: hex(place.tone), opacity: 0.3 }} />
            </>
          )}
          <div className={cx("flex h-full flex-col py-[5%] pr-[5.25%]", panel ? "pl-[27.75%]" : "pl-[5.25%]")}>
            <p
              className={cx("font-bold leading-tight", large ? "text-[1.7em]" : "text-[1.35em]", studio && !panel && "pr-[10%]")}
              style={{ color: hex(panel ? place.tone : theme.ink) }}
            >
              {slide.title}
            </p>
            <span aria-hidden className="mt-[0.5em] block h-[0.25em] w-[9%]" style={{ background: hex(studio ? place.tone : theme.ink) }} />
            <ul
              className={cx("mt-[0.9em] space-y-[0.45em] pl-[1.2em] text-[1em] leading-snug", studio ? "list-[square]" : "list-disc")}
              style={{ color: hex(theme.ink) }}
            >
              {slide.bullets.map((b) => (
                <li key={b} style={{ ["--marker" as string]: hex(studio ? place.tone : theme.ink) }} className="marker:text-(--marker)">
                  {b}
                </li>
              ))}
            </ul>
            <p className="mt-auto flex justify-between text-[0.7em]" style={{ color: hex(theme.muted) }}>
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
  const style = deck.style ?? DEFAULT_SLIDE_STYLE;
  const theme = SLIDE_THEMES[style];
  const places = slidePlaces(deck, theme);
  const look = { theme, studio: style === "studio" };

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
                <SlideFace slide={s} index={i} total={total} deckTitle={deck.title} place={places[i]} {...look} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div>
          <div aria-live="polite" aria-label={PRESENTATION_COPY.slideOf(index + 1, total)}>
            <SlideFace slide={slide} index={index} total={total} deckTitle={deck.title} place={places[index]} {...look} large />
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
