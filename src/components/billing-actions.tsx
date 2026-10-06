"use client";

import { useState } from "react";
import { cancelSubscriptionAction, type BillingResult } from "@/lib/actions/billing";
import { BILLING_COPY } from "@/lib/copy/billing";
import { ERROR_COPY } from "@/lib/copy/loading";
import { Loader } from "./loader";
import { buttonClass } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const P = BILLING_COPY.page;

/** Cancel control for the international monthly plan on the Billing page (it runs to the period end). */
export function BillingActions({ endDate }: { endDate: string }) {
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function cancel() {
    setMessage(null);
    startTransition(async () => {
      const result: BillingResult = await cancelSubscriptionAction();
      setConfirm(false);
      setMessage({ ok: result.ok, text: result.message });
    }, () => setMessage({ ok: false, text: ERROR_COPY.action }));
  }

  if (confirm) {
    return (
      <div className="rounded-xl border border-line bg-sunken/60 p-4">
        <p className="text-sm text-ink">{P.cancelConfirm(endDate)}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={pending} aria-busy={pending} onClick={cancel} className={buttonClass("danger", "sm")}>
            {pending && <Loader silent className="text-xs" />}
            {P.cancelYes}
          </button>
          <button type="button" disabled={pending} onClick={() => setConfirm(false)} className={buttonClass("secondary", "sm")}>
            {P.keepPlan}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <button type="button" disabled={pending} onClick={() => setConfirm(true)} className={buttonClass("ghost", "sm")}>
        {P.cancel}
      </button>
      {message && (
        <p aria-live="polite" className={`mt-3 text-sm ${message.ok ? "text-ink" : "text-danger"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
