"use client";

import { useEffect, useMemo, useState } from "react";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { pickModes } from "@/lib/presentation/deck-modes";
import { DEFAULT_DECK_THEME, modeColors } from "@/lib/presentation/deck-theme";
import { slideImageCaptions, slideTexts, type StoredDeck, type StoredSlide } from "@/lib/presentation/stored-deck";
import { ChevronDownIcon } from "./icons";
import { buttonClass, cx } from "./ui";

const hex = (c: string) => `#${c}`;
const C = PRESENTATION_COPY;

/** One slide's text on a 16:9 face in the deck's own colours and fonts. Pictures show as captions only. */
function Face({ slide, mode, number, deckTitle, large = false }: { slide: StoredSlide; mode: "dark" | "light"; number: number; deckTitle: string; large?: boolean }) {
  const theme = DEFAULT_DECK_THEME;
  const c = modeColors(theme, mode);
  const layout = (slide as { layout: string }).layout;
  const title = (slide as { title?: string }).title ?? "";
  const cover = layout === "cover";
  const closing = layout === "closing";
  const texts = slideTexts(slide).filter((t) => (cover ? t !== title : true));
  const pictures = slideImageCaptions(slide);
  return (
    <div
      className={cx("relative aspect-video w-full overflow-hidden rounded-xl border border-line shadow-soft", large ? "text-[clamp(0.55rem,1.5vw,0.95rem)]" : "text-[0.45rem]")}
      style={{ background: hex(c.background), color: hex(c.body), fontFamily: `${theme.fonts.body}, Arial, sans-serif` }}
    >
      <span aria-hidden className="absolute -right-[4%] -top-[10%] aspect-square w-[28%] rounded-full opacity-80" style={{ background: hex(c.accent), display: cover || closing ? undefined : "none" }} />
      <div className={cx("relative flex h-full flex-col px-[6%] py-[5%]", cover || closing ? "justify-center" : "justify-start", closing && "items-center text-center")}>
        {title && (
          <h3 className={cx("font-bold leading-tight", cover || closing ? "text-[2.4em]" : "text-[1.7em]")} style={{ color: hex(c.title), fontFamily: `${theme.fonts.title}, Georgia, serif` }}>
            {title}
          </h3>
        )}
        <span aria-hidden className="my-[2%] block h-[0.3em] w-[8%] rounded" style={{ background: hex(c.accent) }} />
        <div className="space-y-[1.2%] overflow-hidden leading-snug" style={{ color: hex(cover || closing ? c.muted : c.body) }}>
          {texts.map((t, i) => (
            <p key={i} className={layout === "table" ? "font-mono" : undefined}>
              {t}
            </p>
          ))}
        </div>
        {pictures.length > 0 && (
          <ul className="mt-auto flex flex-wrap gap-[1.5%] pt-[2%]">
            {pictures.map((p, i) => (
              <li key={i} className="rounded px-[1.5%] py-[0.5%] text-[0.85em]" style={{ background: hex(c.surface), color: hex(c.onSurface) }}>
                {C.designed.imageOnSlide}: {p}
              </li>
            ))}
          </ul>
        )}
      </div>
      {!cover && (
        <div className="absolute inset-x-[6%] bottom-[2.5%] flex justify-between text-[0.8em]" style={{ color: hex(c.muted) }}>
          <span className="truncate">{deckTitle}</span>
          <span>{number}</span>
        </div>
      )}
    </div>
  );
}

function NoteList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Slide-by-slide viewer for a designed deck, with a grid of every slide and the generation note. */
export function DesignedDeckPreview({ deck }: { deck: StoredDeck }) {
  const [index, setIndex] = useState(0);
  const [grid, setGrid] = useState(false);
  const total = deck.slides.length;
  const modes = useMemo(() => pickModes(deck.slides as unknown as { layout: never }[]), [deck.slides]);
  const layoutName = (s: StoredSlide) => C.designed.layouts[(s as { layout: string }).layout] ?? "";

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

  const note = deck.note;
  const skipped = note.imagesSkipped.map((s) => `${s.name}: ${s.reason}`);
  const notes = (deck.slides[index] as { notes?: string }).notes;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{C.slideCount(total)}</p>
        <button type="button" onClick={() => setGrid((g) => !g)} className="text-sm font-semibold text-accent hover:underline">
          {grid ? C.showOne : C.showAll}
        </button>
      </div>
      {grid ? (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {deck.slides.map((s, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => {
                  setIndex(i);
                  setGrid(false);
                }}
                className="block w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                aria-label={`${C.slideOf(i + 1, total)}: ${layoutName(s)}`}
              >
                <Face slide={s} mode={modes[i]} number={i + 1} deckTitle={deck.title} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div>
          <div aria-live="polite" aria-label={`${C.slideOf(index + 1, total)}: ${layoutName(deck.slides[index])}`}>
            <Face slide={deck.slides[index]} mode={modes[index]} number={index + 1} deckTitle={deck.title} large />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <button type="button" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className={buttonClass("secondary", "sm")}>
              <ChevronDownIcon className="size-4 rotate-90" aria-hidden />
              {C.previous}
            </button>
            <span className="text-sm text-muted">{C.slideOf(index + 1, total)}</span>
            <button type="button" onClick={() => setIndex((i) => Math.min(total - 1, i + 1))} disabled={index === total - 1} className={buttonClass("secondary", "sm")}>
              {C.next}
              <ChevronDownIcon className="size-4 -rotate-90" aria-hidden />
            </button>
          </div>
          {notes && (
            <div className="mt-4 rounded-xl bg-sunken/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{C.notes}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink">{notes}</p>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-faint">{C.designed.previewNote}</p>
      <details className="rounded-xl border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold text-ink">{C.designed.noteTitle}</summary>
        <div className="mt-3 space-y-4">
          {note.structure && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{C.designed.structure}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink">{note.structure}</p>
            </div>
          )}
          <NoteList title={C.designed.assumptions} items={note.assumptions} />
          <NoteList title={C.designed.imagesUsed} items={note.imagesUsed} />
          <NoteList title={C.designed.imagesSkipped} items={skipped} />
          <NoteList title={C.designed.removed} items={note.removed} />
        </div>
      </details>
    </div>
  );
}
