"use client";

import Link from "next/link";
import { useEffect } from "react";
import { sendEvent } from "@/lib/analytics/client";
import { cx } from "../ui";
import { buttonClass } from "../ui";
import { PRICING_HREF } from "@/lib/billing/links";
import { COST_COPY } from "@/lib/copy/cost";
import { CoinIcon } from "../icons";

/**
 * One primary action with its cost beside it. On phones it sticks just above the tab bar. At zero coins the
 * action is replaced by "Top up" so the next step is never a dead end.
 */
export function StickyActionBar({
  label,
  cost,
  href,
  onClick,
  zeroBalance = false,
  sticky = true,
}: {
  label: string;
  /** Preformatted cost or status text shown beside the button. */
  cost?: string | null;
  href?: string;
  onClick?: () => void;
  zeroBalance?: boolean;
  sticky?: boolean;
}) {
  useEffect(() => {
    if (zeroBalance) sendEvent("zero_balance_shown");
  }, [zeroBalance]);
  const action = cx(buttonClass("primary", "lg"), "shrink-0");
  return (
    <div
      className={cx(
        "z-30 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-pop",
        sticky && "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] min-[600px]:bottom-4",
      )}
    >
      <div className="min-w-0 text-sm">
        {zeroBalance ? (
          <>
            <p className="font-semibold text-ink">{COST_COPY.zero.title}</p>
            <p className="text-muted">{COST_COPY.zero.body}</p>
          </>
        ) : (
          <>
            <p className="truncate font-semibold text-ink">{label}</p>
            {cost && (
              <p className="flex items-center gap-1.5 text-muted">
                <CoinIcon className="size-3.5 shrink-0" />
                {cost}
              </p>
            )}
          </>
        )}
      </div>
      {zeroBalance ? (
        <Link href={`${PRICING_HREF}#top-ups`} className={action}>
          {COST_COPY.zero.topUp}
        </Link>
      ) : href ? (
        <Link href={href} className={action}>
          {label}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={action}>
          {label}
        </button>
      )}
    </div>
  );
}
