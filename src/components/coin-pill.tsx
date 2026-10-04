"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PLANS_HREF } from "@/lib/billing/links";
import { WALLET_EVENT, type WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { CoinIcon } from "./icons";

/** "120 coins left · 40 today": a compact balance for page headers, kept in step with the header meter. */
export function CoinPill({ initial }: { initial: WalletSummary }) {
  const [summary, setSummary] = useState(initial);

  useEffect(() => {
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<WalletSummary | undefined>).detail;
      if (detail) setSummary(detail);
      else
        fetch("/api/wallet", { cache: "no-store" })
          .then((r) => (r.ok ? (r.json() as Promise<WalletSummary>) : null))
          .then((next) => next && setSummary(next))
          .catch(() => {});
    };
    window.addEventListener(WALLET_EVENT, onUpdate);
    return () => window.removeEventListener(WALLET_EVENT, onUpdate);
  }, []);

  const left = summary.month?.remaining ?? summary.free?.remaining ?? 0;
  const today = summary.daily?.remaining;

  return (
    <Link
      href={PLANS_HREF}
      title={COINS_COPY.pillLabel}
      className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm text-muted shadow-sm transition-all hover:border-accent/50 hover:text-ink active:scale-[0.98]"
    >
      <CoinIcon className="size-4 shrink-0 text-accent" aria-hidden />
      <span className="font-semibold tabular-nums text-ink">{COINS_COPY.pillLeft(left)}</span>
      {today != null && (
        <>
          <span className="text-faint" aria-hidden="true">
            ·
          </span>
          <span className="tabular-nums">{COINS_COPY.pillToday(today)}</span>
        </>
      )}
    </Link>
  );
}
