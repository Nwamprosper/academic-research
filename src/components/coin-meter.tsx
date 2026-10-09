"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { PRICING_HREF } from "@/lib/billing/links";
import { meterTone, remainingShare, type MeterTone, type WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { planName } from "@/lib/copy/plans";
import { CoinIcon } from "./icons";
import { Badge, cx } from "./ui";
import { useDismiss } from "./use-dismiss";
import { useWallet } from "./use-wallet";

const TONE_CLASS: Record<MeterTone, string> = {
  good: "bg-meter-good",
  warn: "bg-meter-warn",
  low: "bg-meter-low",
};

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cx("block h-1.5 overflow-hidden rounded-full bg-sunken", className)} aria-hidden="true">
      <span className={cx("meter-fill block h-full rounded-full", TONE_CLASS[meterTone(value)])} style={{ width: `${value * 100}%` }} />
    </span>
  );
}

/**
 * The coin bag in the header: the coins left with a fill meter (share of this cycle's coins), and a panel
 * with the balance, the monthly pool, the last five movements, Top up and "How coins work".
 */
export function CoinMeter({ initial }: { initial: WalletSummary }) {
  const { open, setOpen, ref } = useDismiss();
  const [drop, setDrop] = useState<{ key: number; amount: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const onChange = useCallback((prev: WalletSummary, next: WalletSummary) => {
    const spent = prev.total - next.total;
    if (spent > 0) {
      setDrop({ key: Date.now(), amount: spent });
      setAnnouncement(COINS_COPY.spentAnnouncement(spent));
    }
  }, []);
  const { summary, refresh } = useWallet(initial, onChange);

  useEffect(() => {
    if (!drop) return;
    const id = setTimeout(() => setDrop(null), 1500);
    return () => clearTimeout(id);
  }, [drop]);

  function toggle() {
    if (!open) refresh();
    setOpen(!open);
  }

  const share = remainingShare(summary);
  const percent = Math.round(share * 100);
  const actionHref = summary.canTopUp ? `${PRICING_HREF}#top-ups` : PRICING_HREF;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${COINS_COPY.meterOpen}: ${COINS_COPY.pillLeft(summary.total)}`}
        className="flex h-8.5 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-muted transition-colors hover:text-ink"
      >
        <CoinIcon className="size-4 shrink-0" />
        <span className="text-xs font-semibold tabular-nums text-ink">{summary.total.toLocaleString("en-GB")}</span>
        <Bar value={share} className="hidden w-10 sm:block" />
      </button>

      {drop && (
        <span
          key={drop.key}
          aria-hidden="true"
          className="animate-coin-drop pointer-events-none absolute left-1/2 top-full z-40 mt-1 -translate-x-1/2 rounded-full bg-accent px-2 py-0.5 text-[0.6875rem] font-semibold tabular-nums text-on-accent shadow-pop"
        >
          −{drop.amount}
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>

      {open && (
        <div
          role="dialog"
          aria-label={COINS_COPY.meterLabel}
          className="animate-fade-up absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-4 shadow-pop"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-faint">{COINS_COPY.meterLabel}</p>
            <Badge tone="accent">{planName(summary.plan)}</Badge>
          </div>

          <div className="mt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold tabular-nums text-ink">{summary.total.toLocaleString("en-GB")}</span>
              <span className="text-xs tabular-nums text-muted">{COINS_COPY.ofCycle(percent)}</span>
            </div>
            <Bar value={share} className="mt-2 h-2" />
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
              onClick={() => setOpen(false)}
              className="flex h-8 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-on-accent transition-colors hover:bg-accent/90"
            >
              {summary.canTopUp ? COINS_COPY.topUp : COINS_COPY.upgrade}
            </Link>
            <Link
              href="/help/guides/how-coins-work"
              onClick={() => setOpen(false)}
              className="flex h-8 items-center justify-center rounded-lg border border-line text-xs font-semibold text-ink transition-colors hover:bg-sunken"
            >
              {COINS_COPY.howCoinsWork}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
