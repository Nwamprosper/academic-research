"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { remainingShare, type WalletSummary } from "@/lib/billing/types";
import { COINS_COPY } from "@/lib/copy/coins";
import { CoinIcon } from "./icons";
import { CoinBar, CoinSheet } from "./ui/coin-sheet";
import { useDismiss } from "./use-dismiss";
import { useWallet } from "./use-wallet";

const PHONE = "(max-width: 639px)";

function usePhone() {
  return useSyncExternalStore(
    (notify) => {
      const query = matchMedia(PHONE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => matchMedia(PHONE).matches,
    () => false,
  );
}

/**
 * The coin pill in every header: the coins left with a fill meter. Opens the coin sheet: a popover on
 * larger screens, a bottom sheet on phones (portalled out of the sticky header so it sits above the tab bar).
 */
export function CoinMeter({ initial }: { initial: WalletSummary }) {
  const { open, setOpen, ref } = useDismiss();
  const phone = usePhone();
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

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${COINS_COPY.meterOpen}: ${COINS_COPY.pillLeft(summary.total)}`}
        className="flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8.5 sm:px-2.5"
      >
        <CoinIcon className="size-4 shrink-0" />
        <span className="text-xs font-semibold tabular-nums text-ink">{summary.total.toLocaleString("en-GB")}</span>
        <CoinBar value={share} className="hidden w-10 sm:block" />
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

      {open && !phone && (
        <div
          role="dialog"
          aria-label={COINS_COPY.meterLabel}
          className="animate-fade-up absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-4 shadow-pop"
        >
          <CoinSheet summary={summary} onNavigate={() => setOpen(false)} />
        </div>
      )}
      {open &&
        phone &&
        createPortal(
          // Stops the document-level outside-click listener from closing the sheet before a tap lands.
          <div onPointerDown={(e) => e.stopPropagation()}>
            <div className="fixed inset-0 z-[70] bg-overlay" onClick={() => setOpen(false)} aria-hidden="true" />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={COINS_COPY.meterLabel}
              className="animate-fade-up fixed inset-x-0 bottom-0 z-[71] max-h-[85dvh] overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-pop"
            >
              <CoinSheet summary={summary} onNavigate={() => setOpen(false)} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
