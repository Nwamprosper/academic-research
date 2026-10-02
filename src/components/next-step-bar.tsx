"use client";

import { useState, type FormEvent } from "react";
import { NEXT_STEP_COPY, PICKS_COPY, type NextStepId } from "@/lib/copy";
import { ArrowRightIcon, BookmarkIcon, SparkleIcon, XIcon } from "./icons";
import { cx } from "./ui";

/** No AI yet: every option answers with friendly copy from NEXT_STEP_COPY. */
export function NextStepBar({ count, onOpenPicks }: { count: number; onOpenPicks: () => void }) {
  const [selected, setSelected] = useState<NextStepId | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [text, setText] = useState("");

  function replyFor(id: NextStepId) {
    const r = NEXT_STEP_COPY.replies;
    return id === "save" ? r.save(count) : r[id];
  }

  function pick(id: NextStepId) {
    const next = selected === id ? null : id;
    setSelected(next);
    setReply(next ? replyFor(next) : null);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected && !text.trim()) return;
    setReply(selected ? replyFor(selected) : NEXT_STEP_COPY.replies.freeText);
    setText("");
  }

  return (
    <div className="animate-fade-up sticky bottom-4 z-20 mt-8">
      {reply && (
        <div
          role="status"
          className="animate-fade-up mb-2 flex items-start gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink shadow-pop"
        >
          <SparkleIcon className="mt-0.5 size-4 shrink-0 text-accent" />
          <p className="flex-1 leading-relaxed">{reply}</p>
          <button
            type="button"
            onClick={() => setReply(null)}
            className="grid size-6 shrink-0 place-items-center rounded-md text-faint hover:bg-sunken hover:text-ink"
            aria-label="Dismiss"
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={submit} className="rounded-3xl border border-line bg-surface/95 p-3 shadow-pop backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-2 pt-0.5">
          <p className="text-sm font-semibold text-ink">{NEXT_STEP_COPY.prompt}</p>
          <button
            type="button"
            onClick={onOpenPicks}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-ink @4xl:hidden"
          >
            <BookmarkIcon className="size-3.5" />
            {PICKS_COPY.count(count)}
          </button>
        </div>

        <div className="mt-2 flex items-center gap-2 rounded-2xl bg-sunken py-1.5 pl-4 pr-1.5">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={NEXT_STEP_COPY.inputPlaceholder}
            aria-label="What do you want to do next?"
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Send"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover"
          >
            <ArrowRightIcon className="size-4" strokeWidth={2.2} />
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5 px-1 pb-0.5">
          {NEXT_STEP_COPY.options.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => pick(option.id)}
              aria-pressed={selected === option.id}
              className={cx(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                selected === option.id
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
