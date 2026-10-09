import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { Celebration } from "@/components/celebration";
import { ChatNudge } from "@/components/chat/chat-nudge";
import { buttonClass, Card } from "@/components/ui";
import type { SettleResult } from "@/lib/billing/fulfil";
import { applyFlutterwaveTransaction } from "@/lib/billing/flutterwave/apply";
import { flutterwaveConfigured, verifyByReference, verifyTransaction as verifyFlutterwave } from "@/lib/billing/flutterwave/client";
import { BILLING_HREF, GROUPS_HREF, PRICING_HREF } from "@/lib/billing/links";
import { applyPaystackTransaction } from "@/lib/billing/paystack/apply";
import { paystackConfigured, verifyTransaction as verifyPaystack } from "@/lib/billing/paystack/client";
import { BILLING_COPY } from "@/lib/copy/billing";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.result.title };

const R = BILLING_COPY.result;

type Outcome = SettleResult["status"] | "unknown";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;

async function verify(processor: string, reference: string, transactionId: string | null): Promise<SettleResult> {
  if (processor === "paystack" && paystackConfigured()) return applyPaystackTransaction(await verifyPaystack(reference));
  if (processor === "flutterwave" && flutterwaveConfigured()) {
    return applyFlutterwaveTransaction(transactionId ? await verifyFlutterwave(transactionId) : await verifyByReference(reference));
  }
  return { status: "pending" };
}

/**
 * Both processors send the buyer here after checkout (Paystack with `reference`, Flutterwave with `tx_ref`
 * and `transaction_id`). The payment is verified and fulfilled here as well as by the webhook.
 */
async function settle(userId: string, params: Record<string, string | string[] | undefined>) {
  const reference = one(params.reference) ?? one(params.trxref) ?? one(params.tx_ref);
  if (!reference) return { outcome: "unknown" as Outcome };
  const payment = await db.payment.findUnique({
    where: { reference },
    select: { userId: true, status: true, processor: true, order: { select: { kind: true, coins: true, groupId: true, group: { select: { code: true } } } } },
  });
  if (!payment || payment.userId !== userId) return { outcome: "unknown" as Outcome };
  const order = payment.order;
  if (payment.status === "success") return { outcome: "already" as Outcome, order };
  // A Flutterwave checkout the buyer closed comes back with status=cancelled and no transaction to verify.
  if (payment.processor === "flutterwave" && one(params.status) === "cancelled") return { outcome: "failed" as Outcome, order };
  try {
    const result = await verify(payment.processor, reference, one(params.transaction_id));
    return { outcome: result.status as Outcome, order };
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.return_verify_failed", error: error instanceof Error ? error.message : "UnknownError" }));
    return { outcome: "pending" as Outcome, order };
  }
}

export default async function BillingReturnPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { outcome, order } = await settle(user.id, await searchParams);
  const success = outcome === "applied" || outcome === "already";
  const seat = order?.kind === "group_seat";

  if (success && order && !seat) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 pb-16 pt-10 sm:px-6">
        <Celebration coins={order.coins} subscription={order.kind === "subscription"} />
      </div>
    );
  }

  const message = success && seat ? R.seatPaid : outcome === "pending" ? R.pending : outcome === "failed" ? R.failed : R.unknown;
  const groupHref = order?.group?.code ? `${GROUPS_HREF}/${order.group.code}` : GROUPS_HREF;

  return (
    <div className="mx-auto w-full max-w-lg px-4 pb-16 pt-10 sm:px-6">
      {outcome === "pending" && <AutoRefresh />}
      {outcome === "failed" && <ChatNudge kind="checkout" />}
      <Card className="px-6 py-6">
        <h1 className="text-xl font-bold tracking-tight">{R.title}</h1>
        <p role="status" className="mt-3 text-sm leading-relaxed text-ink">
          {message}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {success && seat ? (
            <Link href={groupHref} className={buttonClass("primary", "sm")}>
              {R.toGroup}
            </Link>
          ) : (
            <Link href={PRICING_HREF} className={buttonClass("primary", "sm")}>
              {R.toPricing}
            </Link>
          )}
          <Link href={BILLING_HREF} className={buttonClass("secondary", "sm")}>
            {R.toBilling}
          </Link>
        </div>
      </Card>
    </div>
  );
}
