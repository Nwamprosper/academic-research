"use client";

import { VOICE_COPY as C } from "@/lib/copy/voice";
import { CheckIcon, XIcon } from "./icons";
import { MicIcon, MicOffIcon, StopIcon } from "./control-icons";
import { cx } from "./ui";
import type { Dictation } from "./use-dictation";

const BAR_DELAYS = ["0ms", "150ms", "300ms", "450ms"];

/** Recording indicator: a pulsing dot and a small animated waveform (static with reduced motion). */
function Recording() {
  return (
    <span className="flex items-center gap-1.5 pl-1 pr-0.5 text-xs font-semibold text-danger" aria-hidden="true">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full rounded-full bg-danger opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2 rounded-full bg-danger" />
      </span>
      <span className="flex h-3.5 items-center gap-0.5">
        {BAR_DELAYS.map((delay, i) => (
          <span
            key={delay}
            className={cx("w-0.5 rounded-full bg-danger/80 motion-safe:animate-pulse", i % 2 ? "h-3.5" : "h-2")}
            style={{ animationDelay: delay }}
          />
        ))}
      </span>
      <span className="hidden sm:inline">{C.listening}</span>
    </span>
  );
}

/**
 * Microphone control for a text field driven by `useDictation`: start / stop toggle,
 * recording indicator, then Keep / Discard. Messages appear in a small bubble above or below.
 */
export function VoiceInputButton({
  dictation,
  placement = "below",
  disabled = false,
  className,
}: {
  dictation: Dictation;
  placement?: "above" | "below";
  disabled?: boolean;
  className?: string;
}) {
  const { supported, status, listening, error } = dictation;
  if (supported === null) return null;

  const pill = "inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-colors";

  return (
    <div className={cx("relative flex shrink-0 items-center gap-1", className)}>
      {listening && <Recording />}

      {status === "review" && (
        <>
          <button
            type="button"
            onClick={dictation.acceptAndFocus}
            aria-label={C.accept}
            title={C.accept}
            className={cx(pill, "bg-accent-soft text-accent-ink hover:bg-accent hover:text-on-accent")}
          >
            <CheckIcon className="size-3.5" strokeWidth={2.2} />
            <span className="hidden sm:inline">{C.acceptShort}</span>
          </button>
          <button
            type="button"
            onClick={dictation.discard}
            aria-label={C.discard}
            title={C.discard}
            className={cx(pill, "text-muted hover:bg-sunken hover:text-ink")}
          >
            <XIcon className="size-3.5" strokeWidth={2.2} />
            <span className="hidden sm:inline">{C.discardShort}</span>
          </button>
        </>
      )}

      {supported ? (
        <button
          type="button"
          onClick={dictation.toggle}
          disabled={disabled && !listening}
          aria-pressed={listening}
          aria-label={listening ? C.stop : C.start}
          title={listening ? C.stop : C.start}
          className={cx(
            "grid size-9 place-items-center rounded-full transition-colors disabled:opacity-50",
            listening ? "bg-danger-bg text-danger hover:bg-danger/20" : "text-faint hover:bg-sunken hover:text-ink",
          )}
        >
          {listening ? <StopIcon className="size-4" /> : <MicIcon className="size-4.5" />}
        </button>
      ) : (
        <button
          type="button"
          onClick={dictation.start}
          aria-disabled="true"
          aria-label={C.unsupported}
          title={C.unsupported}
          className="grid size-9 cursor-not-allowed place-items-center rounded-full text-faint/70"
        >
          <MicOffIcon className="size-4.5" />
        </button>
      )}

      <span className="sr-only" role="status">
        {listening ? C.listening : status === "review" ? C.reviewHint : ""}
      </span>

      {error && (
        <p
          role="alert"
          className={cx(
            "animate-fade-up absolute right-0 z-40 w-64 rounded-xl border border-line bg-surface px-3 py-2 text-xs leading-relaxed text-ink shadow-pop",
            placement === "below" ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          {error}
        </p>
      )}
    </div>
  );
}
