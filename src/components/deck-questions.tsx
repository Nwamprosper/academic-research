"use client";

import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { MAX_FOCUS_LENGTH, TONES, type Tone } from "@/lib/presentation/plan";
import { cx } from "./ui";

const Q = PRESENTATION_COPY.questions;

/** Slide counts offered; "auto" (null) lets the system choose from the document's length. */
export const SLIDE_COUNT_CHOICES: (number | null)[] = [null, 8, 12, 15];

function Chips<T extends string | number | null>({ label, labelId, value, options, onChange, disabled, render }: {
  label: string;
  labelId: string;
  value: T;
  options: T[];
  onChange: (value: T) => void;
  disabled: boolean;
  render: (value: T) => { name: string; hint?: string };
}) {
  return (
    <div>
      <p id={labelId} className="text-xs font-semibold text-ink">
        {label}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => {
          const active = option === value;
          const { name, hint } = render(option);
          return (
            <button
              key={String(option)}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              title={hint}
              onClick={() => onChange(option)}
              className={cx(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-60",
                active ? "border-accent bg-accent-soft text-accent-ink" : "border-line bg-surface text-ink hover:border-line-strong",
              )}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The three optional questions of the presentation wizard. Skipping all of them uses smart defaults. */
export function DeckQuestions({ slideCount, onSlideCount, focus, onFocus, tone, onTone, disabled }: {
  slideCount: number | null;
  onSlideCount: (value: number | null) => void;
  focus: string;
  onFocus: (value: string) => void;
  tone: Tone;
  onTone: (value: Tone) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-5">
      <Chips
        label={Q.slideCount.label}
        labelId="deck-slide-count"
        value={slideCount}
        options={SLIDE_COUNT_CHOICES}
        onChange={onSlideCount}
        disabled={disabled}
        render={(n) => (n === null ? { name: Q.slideCount.auto, hint: Q.slideCount.autoHint } : { name: Q.slideCount.option(n) })}
      />
      <div>
        <label htmlFor="deck-focus" className="text-xs font-semibold text-ink">
          {Q.focus.label}
        </label>
        <textarea
          id="deck-focus"
          value={focus}
          onChange={(e) => onFocus(e.target.value)}
          placeholder={Q.focus.placeholder}
          maxLength={MAX_FOCUS_LENGTH}
          rows={2}
          disabled={disabled}
          className="mt-2 w-full resize-y rounded-xl border border-line bg-canvas/60 px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60"
        />
      </div>
      <Chips
        label={Q.tone.label}
        labelId="deck-tone"
        value={tone}
        options={[...TONES]}
        onChange={onTone}
        disabled={disabled}
        render={(t) => ({ name: Q.tone.names[t], hint: Q.tone.hints[t] })}
      />
      <p className="text-xs leading-relaxed text-muted">{Q.skipHint}</p>
    </div>
  );
}
