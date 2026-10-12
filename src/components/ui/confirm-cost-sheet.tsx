"use client";

import { useEffect, useId } from "react";
import { sendEvent } from "@/lib/analytics/client";
import type { ActionPrice } from "@/lib/billing/types";
import { COST_COPY } from "@/lib/copy/cost";
import { Loader } from "../loader";
import { Button } from "../ui";
import { CostLabel } from "./cost-label";

/** Confirm sheet that states the coin cost before an action runs: a bottom sheet on phones, a dialog from sm. */
export function ConfirmCostSheet({
  open,
  title,
  price,
  confirmLabel,
  pending = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  price: ActionPrice;
  confirmLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const titleId = useId();

  useEffect(() => {
    if (open) sendEvent("cost_confirm_shown", { coins: price.coins });
  }, [open, price.coins]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, pending, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-overlay" onClick={pending ? undefined : onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-fade-up relative w-full max-w-md rounded-t-2xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-pop sm:rounded-2xl"
      >
        <h2 id={titleId} className="font-display text-[length:var(--text-h3)] font-semibold leading-[var(--text-h3-leading)] text-ink">
          {COST_COPY.confirm.title}
        </h2>
        <p className="mt-1 text-sm font-semibold text-ink">{title}</p>
        <p className="mt-2 text-sm text-muted">
          {price.blocked ? (
            price.blocked.message
          ) : (
            <>
              {COST_COPY.confirm.bodyBefore}
              <CostLabel price={price} className="font-semibold text-ink" />
              {COST_COPY.confirm.bodyAfter}
            </>
          )}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="secondary" size="lg" onClick={onClose} disabled={pending}>
            {COST_COPY.confirm.cancel}
          </Button>
          <Button
            size="lg"
            onClick={() => {
              sendEvent("cost_confirmed", { coins: price.coins });
              onConfirm();
            }} disabled={pending || Boolean(price.blocked)}
          >
            {pending ? <Loader silent /> : (confirmLabel ?? COST_COPY.confirm.confirm)}
          </Button>
        </div>
      </div>
    </div>
  );
}
