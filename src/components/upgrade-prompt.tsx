"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { PLANS_HREF } from "@/lib/billing/links";
import type { UpgradePlanCard } from "@/lib/billing/plan-features";
import type { ReasonCode } from "@/lib/billing/types";
import { UPGRADE_COPY, upgradeReasonText } from "@/lib/copy/upgrade";
import { CheckIcon, XIcon } from "./icons";
import { buttonClass } from "./ui";
import { UpgradeButton } from "./upgrade-button";

export type UpgradeRequest = {
  /** Gate reason that led here; picks the opening sentence. */
  reason?: ReasonCode | null;
  /** Overrides the opening sentence (e.g. after the free document is ready). */
  message?: string;
};

/**
 * Student and Pro side by side, from config. A centred dialog from `sm` up and a bottom sheet on narrow
 * screens, like the picks sheet. Escape, the backdrop and the close button dismiss it.
 */
export function UpgradePrompt({
  open,
  plans,
  request,
  onClose,
}: {
  open: boolean;
  plans: UpgradePlanCard[];
  request: UpgradeRequest | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const message = request?.message ?? upgradeReasonText(request?.reason);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-overlay" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-fade-up relative max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-8 shadow-pop sm:max-w-3xl sm:rounded-3xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-bold tracking-tight text-ink sm:text-xl">
              {UPGRADE_COPY.title}
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">{message}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
            aria-label={UPGRADE_COPY.close}
          >
            <XIcon className="size-4" />
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {plans.map((plan) => (
            <section
              key={plan.id}
              aria-labelledby={`${titleId}-${plan.id}`}
              className="flex flex-col rounded-2xl border border-line bg-canvas/60 p-4"
            >
              <h3 id={`${titleId}-${plan.id}`} className="text-base font-bold text-ink">
                {plan.name}
              </h3>
              <p className="mt-0.5 text-xs text-muted">{plan.tagline}</p>
              <p className="mt-3">
                <span className="text-xl font-bold tabular-nums text-ink">{plan.price}</span>{" "}
                <span className="text-xs text-muted">{UPGRADE_COPY.perMonth}</span>
              </p>
              <p className="mt-0.5 text-[0.6875rem] text-faint">{UPGRADE_COPY.vat}</p>
              {plan.lead && <p className="mt-3 text-xs font-semibold text-ink">{plan.lead}</p>}
              <ul className={`${plan.lead ? "mt-1.5" : "mt-3"} flex-1 space-y-1.5 text-[0.8125rem]`}>
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-ink">
                    <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-oa" strokeWidth={2.2} />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <UpgradeButton />
              </div>
            </section>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={buttonClass("ghost", "sm")}>
            {UPGRADE_COPY.notNow}
          </button>
          <Link href={PLANS_HREF} onClick={onClose} className={buttonClass("secondary", "sm")}>
            {UPGRADE_COPY.seeAllPlans}
          </Link>
        </div>
      </div>
    </div>
  );
}

type UpgradeContextValue = { openUpgrade: (request?: UpgradeRequest) => void };

const UpgradeContext = createContext<UpgradeContextValue | null>(null);

/** Hosts one upgrade screen for the app shell; any component can open it with `useUpgradePrompt`. */
export function UpgradeProvider({ plans, children }: { plans: UpgradePlanCard[]; children: ReactNode }) {
  const [request, setRequest] = useState<UpgradeRequest | null>(null);
  const [open, setOpen] = useState(false);
  const openUpgrade = useCallback(
    (next: UpgradeRequest = {}) => {
      if (!plans.length) {
        window.location.assign(PLANS_HREF);
        return;
      }
      setRequest(next);
      setOpen(true);
    },
    [plans.length],
  );
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ openUpgrade }), [openUpgrade]);
  return (
    <UpgradeContext.Provider value={value}>
      {children}
      {plans.length > 0 && <UpgradePrompt open={open} plans={plans} request={request} onClose={close} />}
    </UpgradeContext.Provider>
  );
}

/** Opens the upgrade screen; outside the provider (or without plans) it falls back to the plans page. */
export function useUpgradePrompt(): UpgradeContextValue {
  const context = useContext(UpgradeContext);
  return (
    context ?? {
      openUpgrade: () => {
        window.location.assign(PLANS_HREF);
      },
    }
  );
}
