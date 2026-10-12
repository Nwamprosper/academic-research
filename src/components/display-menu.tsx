"use client";

import { useState } from "react";
import { TEXT_SIZES, saveTextSize, storedTextSize, type TextSize } from "@/lib/display";
import { TypeIcon } from "./icons";
import { cx } from "./ui";
import { useDismiss } from "./use-dismiss";

const LAST_STEP = TEXT_SIZES.length - 1;

/** Text size stepper; the typeface follows the size. Value is read on open, so server and client markup match. */
export function DisplayMenu({ align = "right" }: { align?: "left" | "right" }) {
  const { open, setOpen, ref } = useDismiss();
  const [size, setSize] = useState<TextSize>("md");
  const step = TEXT_SIZES.findIndex((option) => option.id === size);
  const current = TEXT_SIZES[step];

  function toggle() {
    if (!open) setSize(storedTextSize());
    setOpen(!open);
  }

  function goTo(next: number) {
    const option = TEXT_SIZES[Math.min(LAST_STEP, Math.max(0, next))];
    setSize(option.id);
    saveTextSize(option.id);
  }

  const stepButton =
    "grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-surface font-semibold text-ink transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Display settings"
        title="Text size"
        className="grid h-11 w-11 place-items-center min-[600px]:h-8.5 min-[600px]:w-9 rounded-lg border border-line bg-surface text-muted transition-colors hover:text-ink"
      >
        <TypeIcon className="size-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Display settings"
          className={cx(
            "animate-fade-up absolute top-full z-50 mt-2 w-72 rounded-xl border border-line bg-surface p-4 shadow-pop",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-semibold text-faint">Text size</p>
            <p className="text-xs text-muted" aria-live="polite">
              <span className="font-semibold text-ink">{current.label}</span> · {current.font}
            </p>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              disabled={step === 0}
              aria-label="Smaller text"
              className={cx(stepButton, "text-xs")}
            >
              A
            </button>
            <input
              type="range"
              min={0}
              max={LAST_STEP}
              step={1}
              value={step}
              onChange={(e) => goTo(Number(e.target.value))}
              aria-label="Text size"
              aria-valuetext={`${current.label}, ${current.font} font`}
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-accent"
            />
            <button
              type="button"
              onClick={() => goTo(step + 1)}
              disabled={step === LAST_STEP}
              aria-label="Larger text"
              className={cx(stepButton, "text-lg")}
            >
              A
            </button>
          </div>

          <div className="mt-2 flex justify-between px-14" aria-hidden="true">
            {TEXT_SIZES.map((option, index) => (
              <span key={option.id} className={cx("size-1 rounded-full", index <= step ? "bg-accent" : "bg-line-strong")} />
            ))}
          </div>

          <p className="mt-3 text-xs leading-relaxed text-muted">
            The font follows the size: serif when small, sans-serif by default, modern when large.
          </p>
        </div>
      )}
    </div>
  );
}
