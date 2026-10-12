"use client";

import Link from "next/link";
import { formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { PRICING_HREF } from "@/lib/billing/links";
import { meterTone, remainingShare, type MeterTone, type WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { planName } from "@/lib/copy/plans";
import { Badge, cx } from "../ui";

const TONE_CLASS: Record<MeterTone, string> = {
  good: "bg-meter-good",
  warn: "bg-meter-warn",
  low: "bg-meter-low",
};

export function CoinBar({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cx("block h-1.5 overflow-hidden rounded-full bg-sunken", className)} aria-hidden="true">
      <span className={cx("meter-fill block h-full rounded-full", TONE_CLASS[meterTone(value)])} style={{ width: `${value * 100}%` }} />
    </span>
  );
}

/** The coin panel: balance, cycle meter, monthly pool, last movements, Top up and "How coins work". */
export function CoinSheet({ summary, onNavigate }: { summary: WalletSummary; onNavigate?: () => void }) {
  const share = remainingShare(summary);
  const percent = Math.round(share * 100);
  const actionHref = summary.canTopUp ? `${PRICING_HREF}#top-ups` : PRICING_HREF;

  return (
    <>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-faint">{COINS_COPY.meterLabel}</p>
        <Badge tone="accent">{planName(summary.plan)}</Badge>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-bold tabular-nums text-ink">{summary.total.toLocaleString("en-GB")}</span>
          <span className="text-xs tabular-nums text-muted">{COINS_COPY.ofCycle(percent)}</span>
        </div>
        <CoinBar value={share} className="mt-2 h-2" />
        {summary.month && (
          <p className="mt-2 text-xs text-muted">
            {COINS_COPY.monthPool(summary.month.remaining, summary.month.pool)}
            {summary.month.resetAt && ` · ${COINS_COPY.monthReset} ${formatResetDate(summary.month.resetAt)}`}
          </p>
        )}
        {summary.month && summary.balance > 0 && <p className="mt-0.5 text-xs text-muted">{COINS_COPY.kept(summary.balance)}</p>}
        {!summary.paid && <p className="mt-2 text-[0.6875rem] leading-relaxed text-faint">{COINS_COPY.freeNote}</p>}
      </div>

      <p className="mt-4 text-xs font-semibold text-faint">{COINS_COPY.recent}</p>
      {summary.transactions.length ? (
        <ul className="mt-1.5 divide-y divide-line">
          {summary.transactions.map((t) => (
            <li key={t.id} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
              <span className="min-w-0">
                <span className="block truncate text-ink">{COINS_COPY.actionLabels[t.action] ?? t.action}</span>
                <span className="block text-[0.6875rem] text-faint">{formatTransactionTime(t.createdAt)}</span>
              </span>
              <span className={cx("shrink-0 font-semibold tabular-nums", t.coins < 0 ? "text-ink" : "text-oa")}>{COINS_COPY.signed(t.coins)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-xs text-muted">{COINS_COPY.noActivity}</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link
          href={actionHref}
          onClick={onNavigate}
          className="flex min-h-11 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover sm:min-h-8"
        >
          {summary.canTopUp ? COINS_COPY.topUp : COINS_COPY.upgrade}
        </Link>
        <Link
          href="/help/guides/how-coins-work"
          onClick={onNavigate}
          className="flex min-h-11 items-center justify-center rounded-lg border border-line text-xs font-semibold text-ink transition-colors hover:bg-sunken sm:min-h-8"
        >
          {COINS_COPY.howCoinsWork}
        </Link>
      </div>
    </>
  );
}
