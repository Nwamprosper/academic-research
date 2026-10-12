"use client";

import Link from "next/link";
import { useState } from "react";
import { acknowledgeReminderAction } from "@/lib/actions/billing";
import { PRICING_HREF } from "@/lib/billing/links";
import type { WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { CoinIcon, XIcon } from "./icons";
import { buttonClass } from "./ui";
import { useWallet } from "./use-wallet";

/**
 * Non-blocking coin notices under the header: the low-coin reminder at 50 % and 30 % of the cycle (once
 * each per cycle, dismissed for good with OK), and the empty state at 0 coins (writing paused).
 */
export function LowCoinReminder({ initial }: { initial: WalletSummary }) {
  const { summary } = useWallet(initial);
  const [dismissed, setDismissed] = useState<number | "empty" | null>(null);
  const R = COINS_COPY.reminder;
  const href = summary.canTopUp ? `${PRICING_HREF}#top-ups` : PRICING_HREF;
  const cta = summary.canTopUp ? COINS_COPY.topUp : COINS_COPY.upgrade;

  if (summary.total <= 0 && summary.emailVerified) {
    if (dismissed === "empty") return null;
    return (
      <Notice tone="low" onClose={() => setDismissed("empty")}>
        <p className="font-semibold text-ink">{COINS_COPY.empty.title}</p>
        <p className="text-muted">{COINS_COPY.empty.body}</p>
        <Link href={href} className={buttonClass("primary", "lg")}>
          {cta}
        </Link>
      </Notice>
    );
  }

  const level = summary.reminder;
  if (level == null || dismissed === level) return null;

  function acknowledge() {
    setDismissed(level);
    acknowledgeReminderAction(level!).catch(() => {});
  }

  return (
    <Notice tone={level <= 30 ? "low" : "warn"} onClose={acknowledge}>
      <p className="font-semibold text-ink">{R.title(level)}</p>
      <p className="text-muted">
        {level <= 30 ? R.body30 : R.body50}
        {summary.mainDeliverable && ` ${R.needed(summary.mainDeliverable.label, summary.mainDeliverable.coins)}`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href} className={buttonClass("primary", "lg")} onClick={acknowledge}>
          {cta}
        </Link>
        <button type="button" onClick={acknowledge} className={buttonClass("ghost", "lg")}>
          {R.dismiss}
        </button>
      </div>
    </Notice>
  );
}

function Notice({ tone, onClose, children }: { tone: "warn" | "low"; onClose: () => void; children: React.ReactNode }) {
  return (
    <div role="status" className="px-4 pt-2 sm:px-6">
      <div
        className={`animate-fade-up flex items-start gap-3 rounded-xl border px-3.5 py-3 text-sm ${tone === "low" ? "border-meter-low/40 bg-meter-low/10" : "border-meter-warn/40 bg-meter-warn/10"}`}
      >
        <CoinIcon className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2 leading-relaxed">{children}</div>
        <button type="button" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink" aria-label={COINS_COPY.reminder.dismiss}>
          <XIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}
