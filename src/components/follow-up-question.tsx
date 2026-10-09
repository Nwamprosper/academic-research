"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { startGenerationAction } from "@/lib/actions/generations";
import { opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT } from "@/lib/billing/types";
import { OUTPUT_MANAGE_COPY } from "@/lib/copy/outputs";
import { ERROR_COPY } from "@/lib/copy/loading";
import { MAX_QUESTION_LENGTH } from "@/lib/generation/types";
import { CoinIcon } from "./icons";
import { Button, Textarea } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const C = OUTPUT_MANAGE_COPY.followUp;

/** A follow-up question under a finished answer: answered from the same sources, with this answer as context. */
export function FollowUpQuestion({ projectId, outputId, coins }: { projectId: string; outputId: string; coins: number }) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const question = text.trim();
    if (!question) return setError(C.empty);
    if (question.length > MAX_QUESTION_LENGTH) return setError(C.tooLong(MAX_QUESTION_LENGTH));
    setError(null);
    startTransition(async () => {
      try {
        const result = await startGenerationAction(projectId, "qa", { question, followUpOf: outputId });
        if (result.ok) {
          router.push(`/projects/${projectId}/outputs/${result.outputId}`);
          return;
        }
        if (result.wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: result.wallet }));
        setError(result.message);
        if (result.reason && opensUpgradeScreen(result.reason)) openUpgrade({ reason: result.reason });
      } catch (caught) {
        console.error(caught);
        setError(ERROR_COPY.action);
      }
    });
  }

  return (
    <section aria-labelledby="follow-up-title" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
      <h2 id="follow-up-title" className="text-base font-semibold text-ink">
        {C.title}
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">{C.hint}</p>
      <form onSubmit={submit} className="mt-3 space-y-2">
        <Textarea
          aria-labelledby="follow-up-title"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={C.placeholder}
          maxLength={MAX_QUESTION_LENGTH * 2}
          rows={2}
          disabled={pending}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" loading={pending}>
            {pending ? C.sending : C.send}
            <span className="inline-flex items-center gap-1 tabular-nums opacity-80">
              <CoinIcon className="size-3.5" />
              {coins.toLocaleString("en-GB")}
            </span>
          </Button>
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
