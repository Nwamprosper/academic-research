"use server";

import { revalidatePath } from "next/cache";
import { acknowledgeReminder } from "@/lib/billing/gate";
import { cancelSubscription } from "@/lib/billing/flutterwave/client";
import { priceCheckout, startCheckout, type CheckoutRequest, type Processor } from "@/lib/billing/orders";
import type { Quote } from "@/lib/billing/quote";
import { BILLING_COPY } from "@/lib/copy/billing";
import { db } from "@/lib/db";
import { recordConsent } from "@/lib/legal/consent";
import { takeRateHit } from "@/lib/security/rate-limit";
import { requireUser } from "@/lib/session";

const E = BILLING_COPY.errors;

export type QuoteView = { ok: true; quote: Quote; creditAvailable: number; processors: Processor[] } | { ok: false; message: string };
export type CheckoutResult = { ok: true; url: string } | { ok: true; orderId: string } | { ok: false; message: string };
export type BillingResult = { ok: boolean; message: string };

function cleanRequest(input: CheckoutRequest): CheckoutRequest {
  return {
    packageIds: Array.isArray(input.packageIds) ? input.packageIds.filter((id) => typeof id === "string").slice(0, 5) : undefined,
    groupSeatId: typeof input.groupSeatId === "string" ? input.groupSeatId : undefined,
    convertSeatId: typeof input.convertSeatId === "string" ? input.convertSeatId : undefined,
    useCredit: input.useCredit === true,
    referralCode: typeof input.referralCode === "string" ? input.referralCode.slice(0, 20) : null,
  };
}

/** The order summary for the checkout page, priced on the server. */
export async function quoteCheckoutAction(input: CheckoutRequest): Promise<QuoteView> {
  const user = await requireUser();
  const priced = await priceCheckout(user.id, cleanRequest(input));
  if (!priced.ok) return { ok: false, message: E[priced.error] ?? E.INVALID };
  return { ok: true, quote: priced.quote, creditAvailable: priced.creditAvailable, processors: priced.processors };
}

/** Creates the order and returns the processor's payment page (or completes an order paid with credit). */
export async function startCheckoutAction(input: CheckoutRequest & { processor: string; termsAccepted: boolean }): Promise<CheckoutResult> {
  const user = await requireUser();
  if (!(await takeRateHit("checkout", user.id))) return { ok: false, message: E.TOO_FAST };
  const processor: Processor = input.processor === "flutterwave" ? "flutterwave" : "paystack";
  const result = await startCheckout(user.id, { ...cleanRequest(input), processor, termsAccepted: input.termsAccepted === true });
  if (!result.ok) return { ok: false, message: E[result.error] ?? E.FAILED };
  await recordConsent(user.id, "checkout").catch((error) => console.error(JSON.stringify({ event: "consent.record_failed", error: error instanceof Error ? error.name : "UnknownError" })));
  if ("paidWithCredit" in result) {
    revalidatePath("/", "layout");
    return { ok: true, orderId: result.orderId };
  }
  return { ok: true, url: result.url };
}

/** Stops the monthly plan from renewing; it stays active until the end of the period already paid for. */
export async function cancelSubscriptionAction(): Promise<BillingResult> {
  const user = await requireUser();
  const subscription = await db.subscription.findFirst({ where: { userId: user.id, status: { in: ["active", "attention"] } }, orderBy: { startsAt: "desc" } });
  if (!subscription) return { ok: false, message: BILLING_COPY.page.cancelFailed };
  if (subscription.processorSubscriptionId) {
    try {
      await cancelSubscription(subscription.processorSubscriptionId);
    } catch (error) {
      console.error(JSON.stringify({ event: "billing.cancel_failed", error: error instanceof Error ? error.message : "UnknownError" }));
      return { ok: false, message: BILLING_COPY.page.cancelFailed };
    }
  }
  await db.subscription.update({ where: { id: subscription.id }, data: { status: "cancelled", cancelledAt: new Date() } });
  revalidatePath("/account/billing");
  return { ok: true, message: BILLING_COPY.page.cancelled };
}

/** The low-coin reminder was dismissed: not shown again until coins are added. */
export async function acknowledgeReminderAction(level: number): Promise<void> {
  const user = await requireUser();
  if (!Number.isInteger(level) || level < 1 || level > 100) return;
  await acknowledgeReminder(user.id, level);
}

/** Remembers which prices the pricing page opens on. */
export async function setRegionAction(region: string): Promise<void> {
  const user = await requireUser();
  if (region !== "NG" && region !== "INTL") return;
  await db.user.update({ where: { id: user.id }, data: { region } });
}
