"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { PLANS_HREF } from "@/lib/billing/links";
import { isPlanLocked, opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT, type ActionPrice, type ReasonCode, type WalletSummary } from "@/lib/billing/types";
import { OUTPUT_COPY } from "@/lib/copy";
import { COINS_COPY, suggestsUpgrade } from "@/lib/copy/coins";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { MAX_REWRITE_INSTRUCTIONS_LENGTH } from "@/lib/generation/types";
import { LockIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass, cx } from "./ui";
import { ConfirmCostSheet } from "./ui/confirm-cost-sheet";
import { CostLabel } from "./ui/cost-label";
import { useUpgradePrompt } from "./upgrade-prompt";

const C = IT_REPORT_COPY.chapters;

type Result = { ok: boolean; message?: string; reason?: ReasonCode; wallet?: WalletSummary };

/** "Rewrite this chapter" with optional instructions; replaces the chapter in place when it succeeds. */
export function ChapterRewrite({
  projectId,
  outputId,
  chapterId,
  title,
  price,
}: {
  projectId: string;
  outputId: string;
  chapterId: string;
  title: string;
  price: ActionPrice;
  plan: string;
}) {
  const router = useRouter();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error"; upgrade?: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const { openUpgrade } = useUpgradePrompt();
  const locked = isPlanLocked(price);

  function explain(reason: ReasonCode, text: string) {
    setMessage({ text, tone: "info", upgrade: suggestsUpgrade(reason) });
    if (opensUpgradeScreen(reason)) openUpgrade({ reason });
  }

  function toggle() {
    if (price.blocked) {
      explain(price.blocked.reason, price.blocked.message);
      return;
    }
    setMessage(null);
    setOpen((v) => !v);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (instructions.trim().length > MAX_REWRITE_INSTRUCTIONS_LENGTH) {
      setMessage({ text: C.instructionsTooLong(MAX_REWRITE_INSTRUCTIONS_LENGTH), tone: "info" });
      return;
    }
    setMessage(null);
    setConfirming(true);
  }

  function run() {
    const extra = instructions.trim();
    startTransition(async () => {
      let result: Result;
      try {
        const response = await fetch(`/api/projects/${projectId}/outputs/${outputId}/rewrite`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chapterId, instructions: extra || undefined }),
        });
        result = (await response.json().catch(() => ({ ok: false, message: OUTPUT_COPY.errors.failed }))) as Result;
      } catch {
        result = { ok: false, message: OUTPUT_COPY.errors.connection };
      }
      setConfirming(false);
      if (result.wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: result.wallet }));
      if (result.ok) {
        setOpen(false);
        setInstructions("");
        setMessage({ text: C.done, tone: "info" });
        router.refresh();
        return;
      }
      if (result.reason) explain(result.reason, result.message ?? OUTPUT_COPY.errors.failed);
      else setMessage({ text: result.message ?? OUTPUT_COPY.errors.failed, tone: "error" });
    });
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-expanded={open}
        aria-controls={`${formId}-form`}
        aria-disabled={price.blocked ? true : undefined}
        className={cx(
          "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed",
          price.blocked ? "border-dashed border-line text-faint" : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
        )}
      >
        {locked && <LockIcon className="size-3.5 shrink-0" />}
        <span>{C.rewrite}</span>
        <CostLabel price={price} className="font-normal text-faint" />
        {price.blocked && <span className="font-normal text-faint">· {COINS_COPY.reasonShort}</span>}
      </button>

      {open && (
        <form id={`${formId}-form`} onSubmit={submit} className="animate-fade-up mt-2 rounded-2xl border border-line bg-canvas/60 p-3">
          <p className="text-xs font-semibold text-ink">{C.rewriteTitle(title)}</p>
          <label htmlFor={`${formId}-input`} className="mt-2 block text-xs text-muted">
            {C.instructionsLabel}
          </label>
          <textarea
            id={`${formId}-input`}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={C.instructionsPlaceholder}
            maxLength={MAX_REWRITE_INSTRUCTIONS_LENGTH}
            rows={2}
            disabled={pending}
            aria-describedby={`${formId}-hint`}
            className="mt-1 w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60"
          />
          <p id={`${formId}-hint`} className="mt-1 text-[0.6875rem] leading-snug text-faint">
            {C.instructionsHint}
          </p>
          <div className="mt-2.5 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={pending} className={buttonClass("ghost", "lg")}>
              {C.cancel}
            </button>
            <button type="submit" disabled={pending} className={buttonClass("primary", "lg")}>
              {pending ? <Loader label={C.working} showLabel /> : C.submit}
            </button>
          </div>
        </form>
      )}
      <ConfirmCostSheet open={confirming} title={C.rewriteTitle(title)} price={price} confirmLabel={C.submit} pending={pending} onConfirm={run} onClose={() => setConfirming(false)} />

      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={cx("mt-2 text-xs leading-relaxed", message.tone === "error" ? "text-danger" : "text-muted")}
        >
          {message.text}
          {message.upgrade && (
            <>
              {" "}
              <Link href={PLANS_HREF} className="font-semibold text-accent-ink underline-offset-2 hover:underline">
                {COINS_COPY.upgradeLink}
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
