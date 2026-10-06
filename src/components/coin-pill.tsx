"use client";

import Link from "next/link";
import { PRICING_HREF } from "@/lib/billing/links";
import type { WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { CoinIcon } from "./icons";
import { useWallet } from "./use-wallet";

/** "1,240 coins left": a compact balance for page headers, kept in step with the coin bag. */
export function CoinPill({ initial }: { initial: WalletSummary }) {
  const { summary } = useWallet(initial);
  return (
    <Link
      href={PRICING_HREF}
      title={COINS_COPY.pillLabel}
      className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm text-muted shadow-sm transition-all hover:border-accent/50 hover:text-ink active:scale-[0.98]"
    >
      <CoinIcon className="size-4 shrink-0 text-accent" aria-hidden />
      <span className="font-semibold tabular-nums text-ink">{COINS_COPY.pillLeft(summary.total)}</span>
    </Link>
  );
}
