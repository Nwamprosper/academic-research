"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatRefillTime, formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { PLANS_HREF } from "@/lib/billing/links";
import { meterTone, WALLET_EVENT, type MeterTone, type WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { planName } from "@/lib/copy/plans";
import { CoinIcon } from "./icons";
import { Badge, cx } from "./ui";
import { useDismiss } from "./use-dismiss";

const TONE_CLASS: Record<MeterTone, string> = {
  good: "bg-meter-good",
  warn: "bg-meter-warn",
  low: "bg-meter-low",
};

function share(remaining: number, total: number) {
  return total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
}

/** The balance the user meets first: today's coins on paid plans, the free allowance otherwise. */
function primaryRemaining(summary: WalletSummary): number {
  return summary.daily?.remaining ?? summary.free?.remaining ?? 0;
}

function Bar({ remaining, total, className }: { remaining: number; total: number; className?: string }) {
  const value = share(remaining, total);
  return (
    <span className={cx("block h-1.5 overflow-hidden rounded-full bg-sunken", className)} aria-hidden="true">
      <span className={cx("meter-fill block h-full rounded-full", TONE_CLASS[meterTone(value)])} style={{ width: `${value * 100}%` }} />
    </span>
  );
}

function CompactRow({ label, remaining, total }: { label: string; remaining: number; total: number }) {
  return (
    <span className="flex items-center gap-1.5 text-[0.6875rem] leading-none">
      <span className="text-muted">{label}</span>
      <span className="font-semibold tabular-nums text-ink">{COINS_COPY.of(remaining, total)}</span>
      <Bar remaining={remaining} total={total} className="w-10" />
    </span>
  );
}

function DetailBlock({
  label,
  remaining,
  total,
  spentLabel,
  spent,
}: {
  label: string;
  remaining: number;
  total: number;
  spentLabel: string;
  spent: number;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold text-ink">{label}</span>
        <span className="tabular-nums text-muted">
          <span className="font-semibold text-ink">{remaining.toLocaleString("en-GB")}</span> / {total.toLocaleString("en-GB")}
        </span>
      </div>
      <Bar remaining={remaining} total={total} className="mt-1.5" />
      <p className="mt-1 text-[0.6875rem] text-faint">
        {spentLabel}: {COINS_COPY.coinsCount(spent)}
      </p>
    </div>
  );
}

/** Header meter: today's and this month's coins (paid) or the free allowance, with a details popover. */
export function CoinMeter({ initial }: { initial: WalletSummary }) {
  const { open, setOpen, ref } = useDismiss();
  const [summary, setSummary] = useState(initial);
  const [drop, setDrop] = useState<{ key: number; amount: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const latest = useRef(initial);

  useEffect(() => {
    function apply(next: WalletSummary) {
      const spent = primaryRemaining(latest.current) - primaryRemaining(next);
      latest.current = next;
      setSummary(next);
      if (spent > 0) {
        setDrop({ key: Date.now(), amount: spent });
        setAnnouncement(COINS_COPY.spentAnnouncement(spent));
      }
    }
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<WalletSummary | undefined>).detail;
      if (detail) apply(detail);
      else
        fetch("/api/wallet", { cache: "no-store" })
          .then((r) => (r.ok ? (r.json() as Promise<WalletSummary>) : null))
          .then((next) => next && apply(next))
          .catch(() => {});
    };
    window.addEventListener(WALLET_EVENT, onUpdate);
    return () => window.removeEventListener(WALLET_EVENT, onUpdate);
  }, []);

  useEffect(() => {
    if (!drop) return;
    const id = setTimeout(() => setDrop(null), 1500);
    return () => clearTimeout(id);
  }, [drop]);

  function toggle() {
    if (!open) {
      fetch("/api/wallet", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<WalletSummary>) : null))
        .then((next) => {
          if (next) {
            latest.current = next;
            setSummary(next);
          }
        })
        .catch(() => {});
    }
    setOpen(!open);
  }

  const { daily, month, free } = summary;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={COINS_COPY.meterOpen}
        className="flex h-8.5 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-muted transition-colors hover:text-ink"
      >
        <CoinIcon className="size-4 shrink-0" />
        {daily && month ? (
          <span className="hidden flex-col gap-1 sm:flex">
            <CompactRow label={COINS_COPY.today} remaining={daily.remaining} total={daily.cap} />
            <CompactRow label={COINS_COPY.thisMonth} remaining={month.remaining} total={month.pool} />
          </span>
        ) : free ? (
          <span className="hidden sm:flex">
            <CompactRow label={COINS_COPY.coins} remaining={free.remaining} total={free.total} />
          </span>
        ) : null}
        <span className="text-xs font-semibold tabular-nums text-ink sm:hidden">{primaryRemaining(summary)}</span>
      </button>

      {drop && (
        <span
          key={drop.key}
          aria-hidden="true"
          className="animate-coin-drop pointer-events-none absolute left-1/2 top-full z-40 mt-1 -translate-x-1/2 rounded-full bg-accent px-2 py-0.5 text-[0.6875rem] font-semibold tabular-nums text-white shadow-pop"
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

          <div className="mt-3 space-y-4">
            {daily && (
              <DetailBlock
                label={COINS_COPY.today}
                remaining={daily.remaining}
                total={daily.cap}
                spentLabel={COINS_COPY.spentToday}
                spent={daily.spent}
              />
            )}
            {month && (
              <DetailBlock
                label={COINS_COPY.thisMonth}
                remaining={month.remaining}
                total={month.pool}
                spentLabel={COINS_COPY.spentMonth}
                spent={month.spent}
              />
            )}
            {free && (
              <DetailBlock
                label={COINS_COPY.coins}
                remaining={free.remaining}
                total={free.total}
                spentLabel={COINS_COPY.spentTotal}
                spent={free.spent}
              />
            )}
          </div>

          <dl className="mt-4 space-y-1 text-xs">
            {summary.nextRefillAt && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{COINS_COPY.nextRefill}</dt>
                <dd className="text-right font-medium text-ink">{formatRefillTime(summary.nextRefillAt)}</dd>
              </div>
            )}
            {month?.resetAt && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{COINS_COPY.monthReset}</dt>
                <dd className="text-right font-medium text-ink">{formatResetDate(month.resetAt)}</dd>
              </div>
            )}
            {free?.nextTopUpAt && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{COINS_COPY.nextTopUp}</dt>
                <dd className="text-right font-medium text-ink">{formatResetDate(free.nextTopUpAt)}</dd>
              </div>
            )}
          </dl>
          {free && <p className="mt-2 text-[0.6875rem] leading-relaxed text-faint">{COINS_COPY.freeNote(free.weeklyTopUp, free.total)}</p>}

          <p className="mt-4 text-xs font-semibold text-faint">{COINS_COPY.recent}</p>
          {summary.transactions.length ? (
            <ul className="mt-1.5 divide-y divide-line">
              {summary.transactions.map((t) => (
                <li key={t.id} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
                  <span className="min-w-0">
                    <span className="block truncate text-ink">{COINS_COPY.actionLabels[t.action] ?? t.action}</span>
                    <span className="block text-[0.6875rem] text-faint">{formatTransactionTime(t.createdAt)}</span>
                  </span>
                  <span className={cx("shrink-0 font-semibold tabular-nums", t.coins < 0 ? "text-ink" : "text-oa")}>
                    {COINS_COPY.signed(t.coins)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-xs text-muted">{COINS_COPY.noActivity}</p>
          )}

          <Link
            href={PLANS_HREF}
            onClick={() => setOpen(false)}
            className="mt-4 flex h-8 items-center justify-center rounded-lg border border-line text-xs font-semibold text-ink transition-colors hover:bg-sunken"
          >
            {COINS_COPY.viewPlans}
          </Link>
        </div>
      )}
    </div>
  );
}
