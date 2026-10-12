"use client";

import Link from "next/link";
import { PRICING_HREF } from "@/lib/billing/links";
import { remainingShare, type WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { planName } from "@/lib/copy/plans";
import { CoinIcon } from "../icons";
import { useWallet } from "../use-wallet";
import { CoinBar } from "./coin-sheet";

/** Sidebar coin card (desktop): balance, plan and cycle meter, with Top up (or Upgrade). */
export function CoinCard({ initial }: { initial: WalletSummary }) {
  const { summary } = useWallet(initial);
  const href = summary.canTopUp ? `${PRICING_HREF}#top-ups` : PRICING_HREF;
  return (
    <div className="mx-3 mb-3 rounded-xl border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-faint">
          <CoinIcon className="size-4" />
          {COINS_COPY.meterLabel}
        </span>
        <span className="text-xs text-muted">{planName(summary.plan)}</span>
      </div>
      <p className="mt-2 text-xl font-bold tabular-nums text-ink">{summary.total.toLocaleString("en-GB")}</p>
      <CoinBar value={remainingShare(summary)} className="mt-2" />
      <Link
        href={href}
        className="mt-3 flex min-h-11 items-center justify-center rounded-lg border border-line text-xs font-semibold text-ink transition-colors hover:bg-sunken"
      >
        {summary.canTopUp ? COINS_COPY.topUp : COINS_COPY.upgrade}
      </Link>
    </div>
  );
}
