import "server-only";
import { db } from "@/lib/db";
import { getPackages, getPricing } from "@/lib/billing/config";
import { isEnabled } from "@/lib/flags";
import { acceptsSeats, groupPhase } from "@/lib/groups/rules";
import { normaliseReferralCode, walletCreditBalance } from "@/lib/referrals/service";
import { createPayment, flutterwaveConfigured } from "./flutterwave/client";
import { failOrder, fulfilOrder } from "./fulfil";
import { newReference } from "./payment-state";
import { initializeTransaction, paystackConfigured } from "./paystack/client";
import { quoteConversion, quoteGroupSeat, quoteOrder, type Quote } from "./quote";

export type Processor = "paystack" | "flutterwave";

export type CheckoutRequest = {
  /** Packages (one or a bundle), one top-up or one monthly plan. */
  packageIds?: string[];
  /** Pay for an unpaid seat in a group. */
  groupSeatId?: string;
  /** Convert a paid seat in an expired group to an individual package (pay the difference). */
  convertSeatId?: string;
  useCredit?: boolean;
  referralCode?: string | null;
};

export type CheckoutError =
  | "TERMS"
  | "NO_EMAIL"
  | "INVALID"
  | "TOPUP_NEEDS_PACKAGE"
  | "SUBSCRIBED"
  | "SEAT"
  | "PROCESSOR"
  | "UNAVAILABLE"
  | "PAUSED"
  | "SUSPENDED"
  | "FAILED";

export type PricedCheckout = { ok: true; quote: Quote; creditAvailable: number; processors: Processor[]; groupSeatId?: string; groupId?: string } | { ok: false; error: CheckoutError };

function appUrl() {
  return (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
}

function logError(event: string, error: unknown) {
  console.error(JSON.stringify({ event: `billing.${event}`, error: error instanceof Error ? error.message : "UnknownError" }));
}

/** PAYMENT_PROVIDER selects the processor for new payments: "flutterwave" (default) or "paystack". */
export function paymentProvider(): Processor {
  return process.env.PAYMENT_PROVIDER?.trim().toLowerCase() === "paystack" ? "paystack" : "flutterwave";
}

/** Processors that can take this currency right now. Paystack takes naira; Flutterwave naira and dollars. */
export function processorsFor(currency: string): Processor[] {
  const out: Processor[] = [];
  if (paymentProvider() === "paystack" && currency === "NGN" && paystackConfigured()) out.push("paystack");
  if (paymentProvider() === "flutterwave" && flutterwaveConfigured()) out.push("flutterwave");
  return out;
}

/** Packages, group seats or monthly plans the user holds now (top-ups need one of these first). */
export async function hasPaidEntitlement(userId: string): Promise<boolean> {
  const found = await db.entitlement.findFirst({ where: { userId, status: "active", type: { in: ["package", "group_seat", "subscription"] } }, select: { id: true } });
  return Boolean(found);
}

/** Prices a checkout from config only (nothing is stored); used by the checkout page and `startCheckout`. */
export async function priceCheckout(userId: string, request: CheckoutRequest): Promise<PricedCheckout> {
  const [catalogue, pricing, creditBalance] = await Promise.all([getPackages({ all: true }), getPricing(), walletCreditBalance(userId)]);
  const credit = request.useCredit ? creditBalance : 0;

  if (request.groupSeatId || request.convertSeatId) {
    const seatId = request.groupSeatId ?? request.convertSeatId!;
    const seat = await db.groupSeat.findUnique({ where: { id: seatId }, include: { group: true } });
    if (!seat || seat.userId !== userId) return { ok: false, error: "SEAT" };
    const pkg = catalogue.find((p) => p.id === seat.group.packageId);
    if (!pkg) return { ok: false, error: "INVALID" };
    const phase = groupPhase(seat.group, pricing, new Date());
    if (request.groupSeatId) {
      if (seat.status !== "pending" || !acceptsSeats(phase)) return { ok: false, error: "SEAT" };
      return { ok: true, quote: quoteGroupSeat(pkg, pricing), creditAvailable: creditBalance, processors: processorsFor("NGN"), groupSeatId: seat.id, groupId: seat.groupId };
    }
    if (seat.status !== "late" && (seat.status !== "paid" || phase !== "expired")) return { ok: false, error: "SEAT" };
    return { ok: true, quote: quoteConversion(pkg, pricing, credit), creditAvailable: creditBalance, processors: processorsFor("NGN"), groupSeatId: seat.id, groupId: seat.groupId };
  }

  const result = quoteOrder(request.packageIds ?? [], catalogue, pricing, credit);
  if (!result.ok) return { ok: false, error: "INVALID" };
  const quote = result.quote;
  if (quote.kind === "topup" && !(await isEnabled("topups"))) return { ok: false, error: "PAUSED" };
  if (quote.kind === "topup" && !(await hasPaidEntitlement(userId))) return { ok: false, error: "TOPUP_NEEDS_PACKAGE" };
  if (quote.kind === "subscription") {
    const live = await db.subscription.findFirst({ where: { userId, status: { in: ["active", "attention"] } }, select: { id: true } });
    if (live) return { ok: false, error: "SUBSCRIBED" };
    const pkg = catalogue.find((p) => p.id === quote.items[0].packageId);
    if (!pkg?.processorPlanId) return { ok: false, error: "UNAVAILABLE" };
  }
  const processors = processorsFor(quote.currency).filter((p) => quote.kind !== "subscription" || p === "flutterwave");
  return { ok: true, quote, creditAvailable: creditBalance, processors };
}

export type CheckoutOutcome = { ok: true; url: string } | { ok: true; paidWithCredit: true; orderId: string } | { ok: false; error: CheckoutError };

/**
 * Creates the order and payment and returns the processor's payment page. Wallet credit is held on the
 * order at once (given back if the payment fails); an order paid entirely with credit is fulfilled here.
 */
export async function startCheckout(userId: string, request: CheckoutRequest & { processor: Processor; termsAccepted: boolean }): Promise<CheckoutOutcome> {
  if (!request.termsAccepted) return { ok: false, error: "TERMS" };
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true, suspendedAt: true } });
  if (user.suspendedAt) return { ok: false, error: "SUSPENDED" };
  if (!user.email) return { ok: false, error: "NO_EMAIL" };
  const priced = await priceCheckout(userId, request);
  if (!priced.ok) return priced;
  const { quote } = priced;
  const paidWithCredit = quote.totalMinor === 0 && quote.creditMinor > 0;
  if (!paidWithCredit && !priced.processors.includes(request.processor)) return { ok: false, error: "PROCESSOR" };

  const reference = newReference(quote.kind === "subscription" ? "sub" : "ord");
  const referralCode = normaliseReferralCode(request.referralCode);
  const order = await db.$transaction(async (tx) => {
    if (quote.creditMinor > 0) {
      const balance = await walletCreditBalance(userId, tx);
      if (balance < quote.creditMinor) return null;
    }
    const created = await tx.order.create({
      data: {
        userId,
        kind: quote.kind,
        items: quote.items,
        subtotalMinor: quote.subtotalMinor,
        discountType: quote.discountType,
        discountMinor: quote.discountMinor,
        creditMinor: quote.creditMinor,
        vatMinor: quote.vatMinor,
        totalMinor: quote.totalMinor,
        coins: quote.coins,
        currency: quote.currency,
        processor: paidWithCredit ? "credit" : request.processor,
        referralCode: quote.kind === "package" || quote.kind === "bundle" ? referralCode : null,
        groupId: priced.groupId ?? null,
        groupSeatId: priced.groupSeatId ?? null,
        termsAcceptedAt: new Date(),
      },
    });
    if (quote.creditMinor > 0) {
      await tx.walletCredit.create({ data: { userId, amountKobo: -quote.creditMinor, reason: "purchase", referenceId: created.id } });
    }
    if (!paidWithCredit) {
      await tx.payment.create({
        data: { userId, orderId: created.id, reference, processor: request.processor, amountMinor: quote.totalMinor, vatMinor: quote.vatMinor, currency: quote.currency },
      });
    }
    return created;
  });
  if (!order) return { ok: false, error: "INVALID" };

  if (paidWithCredit) {
    await fulfilOrder(order.id);
    return { ok: true, paidWithCredit: true, orderId: order.id };
  }

  const callbackUrl = `${appUrl()}/account/billing/return?processor=${request.processor}`;
  const meta = { userId, orderId: order.id, kind: quote.kind };
  try {
    if (request.processor === "paystack") {
      const data = await initializeTransaction({ email: user.email, amountMinor: quote.totalMinor, currency: quote.currency, reference, callbackUrl, metadata: meta });
      return { ok: true, url: data.authorization_url };
    }
    const pkg = quote.kind === "subscription" ? (await getPackages({ all: true })).find((p) => p.id === quote.items[0].packageId) : null;
    const data = await createPayment({
      reference,
      amountMinor: quote.totalMinor,
      currency: quote.currency,
      redirectUrl: callbackUrl,
      email: user.email,
      name: user.name,
      paymentPlan: pkg?.processorPlanId ?? null,
      meta,
      title: "Libresci",
    });
    return { ok: true, url: data.link };
  } catch (error) {
    logError("checkout_failed", error);
    await db.payment.updateMany({ where: { reference, status: "pending" }, data: { status: "failed" } });
    await failOrder(order.id);
    return { ok: false, error: "FAILED" };
  }
}
