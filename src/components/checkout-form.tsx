"use client";

import Link from "next/link";
import { useState } from "react";
import { quoteCheckoutAction, startCheckoutAction } from "@/lib/actions/billing";
import type { CheckoutRequest, Processor } from "@/lib/billing/orders";
import type { Quote } from "@/lib/billing/quote";
import { formatMoney } from "@/lib/billing/format";
import { BILLING_COPY, packageName } from "@/lib/copy/billing";
import { ERROR_COPY } from "@/lib/copy/loading";
import { Celebration } from "./celebration";
import { Loader } from "./loader";
import { Card, buttonClass, cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const C = BILLING_COPY.checkout;

/** Order summary priced on the server, payment method, wallet credit, referral code and terms. */
export function CheckoutForm({
  request,
  initialQuote,
  creditAvailable,
  processors,
  bundlePct,
  initialReferral,
  showReferral,
}: {
  request: CheckoutRequest;
  initialQuote: Quote;
  creditAvailable: number;
  processors: Processor[];
  bundlePct: number;
  initialReferral: string;
  showReferral: boolean;
}) {
  const [quote, setQuote] = useState(initialQuote);
  const [useCredit, setUseCredit] = useState(false);
  const [processor, setProcessor] = useState<Processor | null>(processors[0] ?? null);
  const [referral, setReferral] = useState(initialReferral);
  const [terms, setTerms] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useSafeTransition();
  const money = (minor: number) => formatMoney(minor, quote.currency);
  const paidWithCredit = quote.totalMinor === 0 && quote.creditMinor > 0;
  const creditUsable = creditAvailable > 0 && quote.currency === "NGN";

  function toggleCredit(next: boolean) {
    setUseCredit(next);
    setMessage(null);
    startTransition(
      async () => {
        const view = await quoteCheckoutAction({ ...request, useCredit: next });
        if (view.ok) setQuote(view.quote);
        else setMessage(view.message);
      },
      () => setMessage(ERROR_COPY.action),
    );
  }

  function pay() {
    if (!terms) {
      setMessage(BILLING_COPY.errors.TERMS);
      return;
    }
    setMessage(null);
    startTransition(
      async () => {
        const result = await startCheckoutAction({ ...request, useCredit, referralCode: referral || null, processor: processor ?? "flutterwave", termsAccepted: terms });
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        if ("url" in result) {
          setMessage(C.redirecting);
          window.location.assign(result.url);
          return;
        }
        setDone(true);
      },
      () => setMessage(ERROR_COPY.action),
    );
  }

  if (done) return <Celebration coins={quote.coins} />;

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_20rem]">
      <Card className="p-5">
        <h2 className="text-base font-bold text-ink">{C.summary}</h2>
        <ul className="mt-3 divide-y divide-line text-sm">
          {quote.items.map((item) => (
            <li key={item.packageId} className="flex items-baseline justify-between gap-3 py-2">
              <span className="text-ink">{packageName(item.packageId)}</span>
              <span className="tabular-nums text-muted">{money(item.priceMinor)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
          <Row label={C.subtotal} value={money(quote.subtotalMinor)} />
          {quote.discountMinor > 0 && (
            <Row
              label={quote.discountType === "bundle" ? C.bundleDiscount(bundlePct) : quote.discountType === "group" ? C.groupDiscount : C.seatPaid}
              value={`− ${money(quote.discountMinor)}`}
            />
          )}
          {quote.vatMinor > 0 && <Row label={C.vat} value={money(quote.vatMinor)} />}
          {quote.creditMinor > 0 && <Row label={C.credit} value={`− ${money(quote.creditMinor)}`} />}
          <Row label={C.total} value={money(quote.totalMinor)} strong />
          {quote.coins > 0 && <Row label={C.coins} value={quote.coins.toLocaleString("en-GB")} />}
        </dl>
        {quote.kind === "group_seat" && <p className="mt-3 text-xs leading-relaxed text-faint">{C.seatNote}</p>}
        {quote.kind === "group_convert" && <p className="mt-3 text-xs leading-relaxed text-faint">{C.convertNote}</p>}
        {quote.kind === "subscription" && <p className="mt-3 text-xs leading-relaxed text-faint">{C.monthlyNote}</p>}
      </Card>

      <Card className="space-y-4 p-5">
        {!paidWithCredit && (
          <fieldset>
            <legend className="text-sm font-semibold text-ink">{C.payWith}</legend>
            {processors.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{BILLING_COPY.errors.UNAVAILABLE}</p>
            ) : (
              <div className="mt-2 space-y-2">
                {processors.map((p) => (
                  <label
                    key={p}
                    className={cx("flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm", processor === p ? "border-accent bg-accent/5" : "border-line")}
                  >
                    <input type="radio" name="processor" value={p} checked={processor === p} onChange={() => setProcessor(p)} className="mt-1 accent-[var(--color-accent)]" />
                    <span>
                      <span className="block font-semibold text-ink">{C.processors[p]}</span>
                      <span className="block text-xs text-muted">{C.processorNotes[p]}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}

        {creditUsable && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" checked={useCredit} disabled={pending} onChange={(e) => toggleCredit(e.target.checked)} className="mt-1 accent-[var(--color-accent)]" />
            {C.applyCredit(formatMoney(creditAvailable, "NGN"))}
          </label>
        )}

        {showReferral && (
          <label className="block text-sm">
            <span className="font-medium text-ink">{C.referral}</span>
            <input
              value={referral}
              onChange={(e) => setReferral(e.target.value.toUpperCase().slice(0, 12))}
              placeholder={C.referralPlaceholder}
              autoComplete="off"
              className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm uppercase text-ink outline-none focus:border-accent"
            />
          </label>
        )}

        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1 accent-[var(--color-accent)]" />
          <span>
            I agree to the{" "}
            <Link href="/terms" target="_blank" className="font-medium text-accent underline-offset-2 hover:underline">
              {C.termsLink}
            </Link>{" "}
            and the{" "}
            <Link href="/privacy" target="_blank" className="font-medium text-accent underline-offset-2 hover:underline">
              {C.privacyLink}
            </Link>
            .
          </span>
        </label>

        <button
          type="button"
          onClick={pay}
          disabled={pending || (!paidWithCredit && !processor)}
          aria-busy={pending}
          className={buttonClass("primary", "md", "w-full")}
        >
          {pending && <Loader silent className="text-xs" />}
          {paidWithCredit ? C.payCredit : C.pay(money(quote.totalMinor))}
        </button>
        {message && (
          <p role="status" className="animate-fade-up text-xs leading-relaxed text-muted">
            {message}
          </p>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", strong && "border-t border-line pt-2 text-base font-bold text-ink")}>
      <dt className={strong ? undefined : "text-muted"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
