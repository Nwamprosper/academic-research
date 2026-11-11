"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { WALLET_EVENT } from "@/lib/billing/types";
import { OUTPUT_COPY } from "@/lib/copy";
import { ERROR_COPY } from "@/lib/copy/loading";
import { toPlainText } from "@/lib/generation/plain";
import { startGenerationAction } from "@/lib/actions/generations";
import { STAGES, type OutputKind, type Stage, type StoredReference, type StreamEvent, type SummaryFormat } from "@/lib/generation/types";
import type { SlideStyle } from "@/lib/presentation/schema";
import type { ScreenLayout } from "@/lib/templates/layout";
import { AlertIcon, CheckIcon, CopyIcon } from "./icons";
import { OutputDocument } from "./output-document";
import { Loader } from "./loader";
import { buttonClass, cx } from "./ui";

type Section = { title: string | null; text: string };

export function StageIndicator({ stage, detail }: { stage: Stage; detail?: string | null }) {
  const current = STAGES.indexOf(stage);
  return (
    <div role="status" aria-live="polite" className="rounded-2xl border border-line bg-surface p-4 shadow-soft">
      <ol className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {STAGES.map((s, i) => {
          const state = i < current ? "done" : i === current ? "active" : "todo";
          return (
            <li key={s} className="flex items-center gap-2 text-xs" aria-current={state === "active" ? "step" : undefined}>
              <span
                className={cx(
                  "grid size-6 shrink-0 place-items-center rounded-full",
                  state === "done" && "bg-oa-bg text-oa",
                  state === "active" && "bg-accent-soft text-accent",
                  state === "todo" && "bg-sunken text-faint",
                )}
              >
                {state === "done" ? (
                  <CheckIcon className="size-3.5" strokeWidth={2.4} />
                ) : state === "active" ? (
                  <Loader silent className="text-[0.8125rem]" />
                ) : (
                  <span className="text-[0.6875rem] font-semibold">{i + 1}</span>
                )}
              </span>
              <span className={cx("font-semibold", state === "todo" ? "text-faint" : "text-ink")}>{OUTPUT_COPY.stages[s]}</span>
            </li>
          );
        })}
      </ol>
      {detail && <p className="mt-3 text-xs text-muted">{detail}</p>}
    </div>
  );
}

/** Starts the pending output on the matching route handler and renders its progress and text. */
export function OutputStream({
  endpoint,
  outputId,
  projectId,
  layout,
}: {
  endpoint: string;
  outputId: string;
  projectId: string;
  /** The finished document's layout, so the text keeps its font and spacing when the stream ends. */
  layout?: ScreenLayout;
}) {
  const router = useRouter();
  const started = useRef(false);
  const [stage, setStage] = useState<Stage>("preparing");
  const [detail, setDetail] = useState<string | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  /** The stream ended without a result (the connection dropped): the output may still be written on the server. */
  const [lost, setLost] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let finished = false;

    const handle = (event: StreamEvent) => {
      switch (event.type) {
        case "stage":
          setStage(event.stage);
          setDetail(event.detail ?? null);
          break;
        case "section":
          setSections((prev) => [...prev, { title: event.title, text: "" }]);
          break;
        case "delta":
          setSections((prev) => {
            if (!prev.length) return [{ title: null, text: event.text }];
            const next = prev.slice();
            const last = next[next.length - 1];
            next[next.length - 1] = { ...last, text: last.text + event.text };
            return next;
          });
          break;
        case "reset":
          setRegenerating(true);
          setSections((prev) => {
            if (!prev.length) return prev;
            const next = prev.slice();
            next[next.length - 1] = { ...next[next.length - 1], text: "" };
            return next;
          });
          break;
        case "done":
          finished = true;
          if (event.wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: event.wallet }));
          router.refresh();
          break;
        case "error":
          finished = true;
          setError(event.message);
          router.refresh();
          break;
      }
    };

    (async () => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ outputId }),
        });
        if (!response.body) throw new Error("no body");
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let newline = buffer.indexOf("\n");
          while (newline >= 0) {
            const raw = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (raw) handle(JSON.parse(raw) as StreamEvent);
            newline = buffer.indexOf("\n");
          }
        }
        if (buffer.trim()) handle(JSON.parse(buffer) as StreamEvent);
        // The stream closed with no "done" or "error": say so, instead of staying on the stage list forever.
        if (!finished) setLost(true);
      } catch {
        setError(OUTPUT_COPY.errors.connection);
      }
    })();
  }, [endpoint, outputId, router, attempt]);

  if (error) return <FailureCard message={error} projectId={projectId} />;
  if (lost) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-paywall/40 bg-paywall-bg p-4 text-sm text-paywall">
        <span>{OUTPUT_COPY.lostConnection}</span>
        <button
          type="button"
          className={buttonClass("secondary", "sm")}
          onClick={() => {
            setLost(false);
            started.current = false;
            setAttempt((n) => n + 1);
          }}
        >
          {OUTPUT_COPY.checkAgain}
        </button>
      </div>
    );
  }

  const markdown = sections.map((s) => (s.title ? `## ${s.title}\n\n${s.text}` : s.text)).join("\n\n");
  return (
    <div className="space-y-5">
      <StageIndicator stage={stage} detail={detail} />
      {regenerating && <p className="rounded-xl bg-paywall-bg px-4 py-2.5 text-xs text-paywall">{OUTPUT_COPY.regenerating}</p>}
      {markdown.trim() && (
        <article className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8" aria-busy="true">
          <OutputDocument markdown={markdown} references={[]} layout={layout} live />
        </article>
      )}
    </div>
  );
}

/** The request of a failed output, so it can be started again as it was. */
export type RetryRequest = {
  kind: OutputKind;
  format?: SummaryFormat;
  question?: string;
  instructions?: string;
  slideStyle?: SlideStyle;
  /** Presentations: the slide count and tone it was created with. */
  deckOptions?: { slideCount: number | null; tone: string };
  /** Results analysis and discussion: the computed results the output was written from. */
  analysisRunId?: string;
};

export function FailureCard({ message, projectId, retry }: { message: string; projectId: string; retry?: RetryRequest }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onRetry() {
    if (!retry || pending) return;
    setPending(true);
    setError(null);
    const { kind, ...options } = retry;
    let result: Awaited<ReturnType<typeof startGenerationAction>>;
    try {
      result = await startGenerationAction(projectId, kind, options);
    } catch (caught) {
      console.error(caught);
      setPending(false);
      setError(ERROR_COPY.action);
      return;
    }
    if (result.ok) {
      router.push(`/projects/${projectId}/outputs/${result.outputId}`);
      return;
    }
    setPending(false);
    setError(result.message);
  }

  return (
    <div role="alert" className="rounded-2xl border border-danger/30 bg-danger-bg p-5">
      <div className="flex items-start gap-3">
        <AlertIcon className="mt-0.5 size-5 shrink-0 text-danger" />
        <div>
          <p className="text-sm font-semibold text-danger">{OUTPUT_COPY.failedTitle}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink">{message}</p>
          {error && <p className="mt-2 text-sm leading-relaxed text-danger">{error}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {retry && (
              <button type="button" onClick={onRetry} disabled={pending} className={buttonClass("primary", "sm")}>
                {pending ? <Loader label={OUTPUT_COPY.retrying} showLabel /> : OUTPUT_COPY.retry}
              </button>
            )}
            <Link href={`/projects/${projectId}`} className="text-sm font-semibold text-accent hover:underline">
              {OUTPUT_COPY.tryAgain}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Another tab (or an earlier visit) is still writing this output: refresh until it is saved. */
export function StillWriting() {
  const router = useRouter();
  const [long, setLong] = useState(false);
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 4000);
    // Past the step limit the server ends the job as failed or paused; until then, say it is slow rather than nothing.
    const slow = setTimeout(() => setLong(true), 5 * 60 * 1000);
    return () => {
      clearInterval(id);
      clearTimeout(slow);
    };
  }, [router]);
  return (
    <div role="status" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-sm text-muted shadow-soft">
      <Loader silent className="text-accent" />
      {long ? OUTPUT_COPY.stillWritingLong : OUTPUT_COPY.inProgress}
    </div>
  );
}

export function CopyButton({ content, references, className }: { content: string; references: StoredReference[]; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(toPlainText(content, references, OUTPUT_COPY.referencesHeading, OUTPUT_COPY.disclosure));
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }
  return (
    <button type="button" onClick={copy} className={className ?? buttonClass("secondary", "sm")} aria-live="polite">
      {state === "copied" ? <CheckIcon className="size-4 text-oa" /> : <CopyIcon className="size-4" />}
      {state === "copied" ? OUTPUT_COPY.copied : state === "failed" ? OUTPUT_COPY.copyFailed : OUTPUT_COPY.copy}
    </button>
  );
}
