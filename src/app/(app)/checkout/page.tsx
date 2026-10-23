import { cookies } from "next/headers";
import Link from "next/link";
import { CheckoutForm } from "@/components/checkout-form";
import { HelpHint } from "@/components/help/help-hint";
import { ArrowLeftIcon } from "@/components/icons";
import { Card } from "@/components/ui";
import { getPricing } from "@/lib/billing/config";
import { PRICING_HREF } from "@/lib/billing/links";
import { priceCheckout, type CheckoutRequest } from "@/lib/billing/orders";
import { BILLING_COPY } from "@/lib/copy/billing";
import { requireUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.checkout.title };

const C = BILLING_COPY.checkout;

const backClass =
  "inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `?items=a,b` (packages, a top-up or a monthly plan), `?seat=` (a group seat) or `?convert=` (pay the difference). */
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params, pricing, cookieStore] = await Promise.all([requireUser(), searchParams, getPricing(), cookies()]);
  const seat = one(params.seat);
  const convert = one(params.convert);
  const items = one(params.items)
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const request: CheckoutRequest = seat ? { groupSeatId: seat } : convert ? { convertSeatId: convert } : { packageIds: items ?? [] };
  const priced = await priceCheckout(user.id, request);
  const referral = (cookieStore.get("ar_ref")?.value ?? "").toUpperCase().slice(0, 12);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-6 sm:px-6">
      <Link href={PRICING_HREF} className={backClass}>
        <ArrowLeftIcon className="size-4" />
        {C.back}
      </Link>
      <h1 className="mt-4 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
        {C.title}
        <HelpHint slug={seat || convert ? "seat-id" : "packages"} />
      </h1>
      <div className="mt-6">
        {priced.ok ? (
          <CheckoutForm
            request={request}
            initialQuote={priced.quote}
            creditAvailable={priced.creditAvailable}
            processors={priced.processors}
            bundlePct={pricing.bundleDiscountPct}
            initialReferral={referral}
            showReferral={priced.quote.kind === "package" || priced.quote.kind === "bundle"}
          />
        ) : (
          <Card className="p-5 text-sm text-muted">{BILLING_COPY.errors[priced.error]}</Card>
        )}
      </div>
    </div>
  );
}
