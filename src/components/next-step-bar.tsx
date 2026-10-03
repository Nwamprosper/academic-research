"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { startGenerationAction } from "@/lib/actions/generations";
import { NEXT_STEP_COPY, OUTPUT_COPY, PICKS_COPY, type NextStepId } from "@/lib/copy";
import { MAX_QUESTION_LENGTH, MIN_PAPERS, SUMMARY_FORMATS, type OutputKind, type SummaryFormat } from "@/lib/generation/types";
import { AlertIcon, ArrowRightIcon, BookmarkIcon, FileTextIcon, XIcon } from "./icons";
import { Loader } from "./loader";
import { cx } from "./ui";
import { useDictation } from "./use-dictation";
import { VoiceInputButton } from "./voice-input-button";

type Reply = { text: string; tone: "info" | "error" };

export function NextStepBar({
  projectId,
  count,
  onOpenPicks,
}: {
  projectId: string;
  count: number;
  onOpenPicks: () => void;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<NextStepId | null>(null);
  const [format, setFormat] = useState<SummaryFormat>("basic");
  const [reply, setReply] = useState<Reply | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<NextStepId | "qa" | null>(null);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const dictation = useDictation({ value: text, onChange: setText, maxLength: MAX_QUESTION_LENGTH * 2, inputRef });

  function start(kind: OutputKind, id: NextStepId | "qa", options: { format?: SummaryFormat; question?: string } = {}) {
    if (busy) return;
    const needed = MIN_PAPERS[kind];
    if (count < needed) {
      const label = kind === "qa" ? NEXT_STEP_COPY.askTask : OUTPUT_COPY.titles[kind];
      setReply({ text: NEXT_STEP_COPY.tooFew(needed, count, label), tone: "info" });
      return;
    }
    setBusy(id);
    setReply(null);
    startTransition(async () => {
      const result = await startGenerationAction(projectId, kind, options);
      if (result.ok) {
        router.push(`/projects/${projectId}/outputs/${result.outputId}`);
        return;
      }
      setBusy(null);
      setReply({ text: result.message, tone: "error" });
    });
  }

  function pick(id: NextStepId) {
    if (id === "save") {
      setSelected(null);
      setReply({ text: NEXT_STEP_COPY.replies.save(count), tone: "info" });
      return;
    }
    if (id === "summary") {
      setReply(null);
      setSelected((v) => (v === "summary" ? null : "summary"));
      return;
    }
    setSelected(id);
    start(id, id);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    dictation.accept();
    const question = text.trim();
    if (!question) {
      if (selected === "summary") start("summary", "summary", { format });
      else setReply({ text: NEXT_STEP_COPY.questionEmpty, tone: "info" });
      return;
    }
    if (question.length > MAX_QUESTION_LENGTH) {
      setReply({ text: NEXT_STEP_COPY.questionTooLong(MAX_QUESTION_LENGTH), tone: "info" });
      return;
    }
    start("qa", "qa", { question });
  }

  return (
    <div className="animate-fade-up sticky bottom-4 z-20 mt-8">
      {reply && (
        <div
          role={reply.tone === "error" ? "alert" : "status"}
          className={cx(
            "animate-fade-up mb-2 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm shadow-pop",
            reply.tone === "error" ? "border-danger/30 bg-danger-bg text-danger" : "border-line bg-surface text-ink",
          )}
        >
          {reply.tone === "error" ? (
            <AlertIcon className="mt-0.5 size-4 shrink-0 text-danger" />
          ) : (
            <FileTextIcon className="mt-0.5 size-4 shrink-0 text-accent" />
          )}
          <p className="flex-1 leading-relaxed">{reply.text}</p>
          <button
            type="button"
            onClick={() => setReply(null)}
            className="grid size-6 shrink-0 place-items-center rounded-md text-faint hover:bg-sunken hover:text-ink"
            aria-label={NEXT_STEP_COPY.dismiss}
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
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={NEXT_STEP_COPY.inputPlaceholder}
            aria-label={NEXT_STEP_COPY.inputLabel}
            aria-describedby="next-step-hint"
            maxLength={MAX_QUESTION_LENGTH * 2}
            disabled={busy !== null}
            readOnly={dictation.listening}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none disabled:opacity-60"
          />
          <VoiceInputButton dictation={dictation} placement="above" disabled={busy !== null} />
          <button
            type="submit"
            aria-label={NEXT_STEP_COPY.send}
            disabled={busy !== null}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            {busy === "qa" ? <Loader label={NEXT_STEP_COPY.starting} /> : <ArrowRightIcon className="size-4" strokeWidth={2.2} />}
          </button>
        </div>
        <p id="next-step-hint" className="sr-only">
          {NEXT_STEP_COPY.questionHint}
        </p>

        <div className="mt-2.5 flex flex-wrap gap-1.5 px-1 pb-0.5">
          {NEXT_STEP_COPY.options.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => pick(option.id)}
              aria-pressed={selected === option.id}
              aria-expanded={option.id === "summary" ? selected === "summary" : undefined}
              disabled={busy !== null}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed",
                selected === option.id
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink disabled:opacity-60",
              )}
            >
              {busy === option.id && <Loader label={NEXT_STEP_COPY.starting} />}
              {option.label}
            </button>
          ))}
        </div>

        {selected === "summary" && (
          <div className="animate-fade-up mt-3 rounded-2xl border border-line bg-canvas/60 p-3">
            <p className="px-1 text-xs font-semibold text-ink" id="summary-format-label">
              {NEXT_STEP_COPY.formatTitle}
            </p>
            <div role="radiogroup" aria-labelledby="summary-format-label" className="mt-2 grid gap-1.5 sm:grid-cols-3">
              {SUMMARY_FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={format === f}
                  onClick={() => setFormat(f)}
                  className={cx(
                    "rounded-xl border px-3 py-2 text-left transition-colors",
                    format === f ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
                  )}
                >
                  <span className={cx("block text-xs font-semibold", format === f ? "text-accent-ink" : "text-ink")}>
                    {NEXT_STEP_COPY.formats[f].label}
                  </span>
                  <span className="mt-0.5 block text-[0.6875rem] leading-snug text-muted">{NEXT_STEP_COPY.formats[f].hint}</span>
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={() => start("summary", "summary", { format })}
                disabled={busy !== null}
                className="inline-flex h-8 items-center gap-2 rounded-lg bg-accent px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {busy === "summary" ? <Loader label={NEXT_STEP_COPY.starting} showLabel /> : NEXT_STEP_COPY.summarise}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
