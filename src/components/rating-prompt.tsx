"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { dismissPromptAction, shouldPromptAction, submitRatingAction } from "@/lib/actions/feedback";
import { sendEvent } from "@/lib/analytics/client";
import { FEEDBACK_COPY } from "@/lib/copy/feedback";
import type { ReviewSite } from "@/lib/feedback/config-schema";
import { isLowRating } from "@/lib/feedback/prompt";
import { AccuracyReport } from "./accuracy-report";
import { Button, Textarea } from "./ui";

const R = FEEDBACK_COPY.rating;

type Phase = "hidden" | "asking" | "comment" | "thanks";

/**
 * A small, optional rating card shown under finished work. It waits out the session grace period, asks the
 * server whether the account is due a prompt (Quiet mode and the admin rules decide), and never blocks anything.
 */
export function RatingPrompt({ trigger, workType, graceSeconds, outputId }: { trigger: "export" | "summary" | "task" | "manual"; workType?: string; graceSeconds: number; outputId?: string }) {
  const [phase, setPhase] = useState<Phase>("hidden");
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [sites, setSites] = useState<ReviewSite[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const wait = Math.max(0, graceSeconds * 1000 - performance.now());
    const timer = window.setTimeout(() => {
      shouldPromptAction()
        .then((show) => {
          if (cancelled || !show) return;
          setPhase("asking");
          sendEvent("prompt_shown", { trigger });
        })
        .catch(() => undefined);
    }, wait);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [graceSeconds, trigger]);

  if (phase === "hidden") return null;

  async function submit(value: number, note: string) {
    setBusy(true);
    setError(false);
    try {
      const result = await submitRatingAction({ stars: value, comment: note, trigger, workType });
      if (!result.ok) return setError(true);
      setSites(result.reviewSites);
      setPhase("thanks");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function pick(value: number) {
    setStars(value);
    sendEvent("star_selected", { stars: value, trigger });
    if (isLowRating(value)) setPhase("comment");
    else void submit(value, "");
  }

  async function dismiss(kind: "later" | "never") {
    setPhase("hidden");
    await dismissPromptAction(kind).catch(() => undefined);
  }

  return (
    <section aria-labelledby="rating-title" className="mt-6 rounded-2xl border border-line bg-surface p-4 text-sm">
      {phase === "thanks" ? (
        <div role="status" className="space-y-2">
          <p className="text-ink">{isLowRating(stars) ? R.thanksLow : R.thanks}</p>
          {isLowRating(stars) && (
            <div className="space-y-2">
              <Link href="/help/contact" className="font-medium text-accent underline">
                {R.support}
              </Link>
              <div>
                <AccuracyReport outputId={outputId} />
              </div>
            </div>
          )}
          {sites.length > 0 && (
            <div>
              <p className="text-muted">{R.reviewTitle}</p>
              <ul className="mt-1 flex flex-wrap gap-3">
                {sites.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline">
                      {s.name}
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted">{R.reviewNote}</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <h2 id="rating-title" className="font-semibold text-ink">
            {R.title}
          </h2>
          <p className="mt-0.5 text-xs text-muted">{R.hint}</p>
          <div role="radiogroup" aria-labelledby="rating-title" className="mt-2 flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={R.starLabel(n)}
                disabled={busy}
                onClick={() => pick(n)}
                className={`size-9 rounded-lg text-xl leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${n <= stars ? "text-accent" : "text-muted"}`}
              >
                {n <= stars ? "★" : "☆"}
              </button>
            ))}
          </div>
          {phase === "comment" && (
            <div className="mt-3 space-y-2">
              <label htmlFor="rating-comment" className="block text-xs text-muted">
                {R.commentLabel}
              </label>
              <Textarea id="rating-comment" rows={3} maxLength={1000} value={comment} placeholder={R.commentPlaceholder} onChange={(e) => setComment(e.target.value)} />
              <Button type="button" size="sm" disabled={busy} onClick={() => void submit(stars, comment)}>
                {R.send}
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger">
              {R.failed}
            </p>
          )}
          <div className="mt-3 flex gap-4 text-xs">
            <button type="button" onClick={() => void dismiss("later")} className="text-muted underline">
              {R.notNow}
            </button>
            <button type="button" onClick={() => void dismiss("never")} className="text-muted underline">
              {R.never}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
