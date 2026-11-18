import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { seatPaid } from "@/lib/groups/service";
import { recordReferralPurchase } from "@/lib/referrals/service";
import { creditCoins, lockWallet, resetMonthlyPool } from "./gate";
import { addMonths } from "./logic";
import type { OrderItem, OrderKind } from "./quote";

const TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 };

function log(event: string, detail: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ event: `billing.${event}`, ...detail }));
}

export type SettleInput = {
  reference: string;
  processor: "paystack" | "flutterwave";
  /** The processor's verdict, normalised. */
  status: "success" | "failed" | "abandoned" | "pending";
  amountMinor: number;
  currency: string;
  processorTxId?: string | null;
  channel?: string | null;
  payerFingerprint?: string | null;
  paidAt?: Date;
};

export type SettleResult = { status: "applied" | "already" | "pending" | "failed" | "ignored"; orderId?: string; kind?: string; coins?: number };

/**
 * A payment reported by a processor (return page, webhook or the nightly reconcile). Matched by our
 * reference; safe to run any number of times: only the call that moves the payment out of "pending" acts,
 * and `fulfilOrder` is claimed once per order.
 */
export async function settlePayment(input: SettleInput): Promise<SettleResult> {
  const payment = await db.payment.findUnique({ where: { reference: input.reference }, include: { order: { select: { id: true, kind: true, coins: true, items: true } } } });
  if (!payment || payment.processor !== input.processor) return { status: "ignored" };
  const order = payment.order;
  const info = { orderId: order?.id, kind: order?.kind, coins: order?.coins };

  if (input.status !== "success") {
    if (payment.status !== "pending") return { status: payment.status === "success" ? "already" : "failed", ...info };
    if (input.status === "pending") return { status: "pending", ...info };
    const moved = await db.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: input.status, processorTxId: input.processorTxId ?? undefined } });
    if (moved.count && order) await failOrder(order.id);
    return { status: "failed", ...info };
  }

  if (payment.status === "success") {
    if (order) await fulfilOrder(order.id);
    return { status: "already", ...info };
  }
  // The fixed-price Pro plan must match exactly; other orders accept an overpayment.
  const exact = order?.kind === "subscription" && (order.items as { packageId?: string }[] | null)?.[0]?.packageId === "intl_pro";
  if ((exact ? input.amountMinor !== payment.amountMinor : input.amountMinor < payment.amountMinor) || input.currency.toUpperCase() !== payment.currency) {
    log("amount_mismatch", { reference: input.reference, expected: payment.amountMinor, got: input.amountMinor });
    await db.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: "failed" } });
    if (order) await failOrder(order.id);
    return { status: "failed", ...info };
  }
  const claimed = await db.payment.updateMany({
    where: { id: payment.id, status: { in: ["pending", "failed", "abandoned"] } },
    data: {
      status: "success",
      paidAt: input.paidAt ?? new Date(),
      channel: input.channel ?? null,
      processorTxId: input.processorTxId ?? null,
      payerFingerprint: input.payerFingerprint ?? null,
    },
  });
  if (!claimed.count) return { status: "already", ...info };
  if (order) await fulfilOrder(order.id);
  log("payment_settled", { reference: input.reference, kind: order?.kind });
  return { status: "applied", ...info };
}

/** A failed or abandoned checkout: the wallet credit it held is given back (once). */
export async function failOrder(orderId: string) {
  await db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({ where: { id: orderId, status: "pending" }, data: { status: "failed" } });
    if (!moved.count) return;
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { userId: true, creditMinor: true } });
    if (order.userId && order.creditMinor > 0) {
      await tx.walletCredit.create({ data: { userId: order.userId, amountKobo: order.creditMinor, reason: "adjust", referenceId: `release:${orderId}` } });
    }
  }, TX_OPTIONS);
}

export type FulfilResult = { kind: OrderKind; coins: number } | null;

/**
 * Delivers a paid order exactly once: entitlements, ledger rows and coins, the paid tier, group seats and
 * referral commissions. A second call (webhook after the return page, or a retry) does nothing.
 */
export async function fulfilOrder(orderId: string): Promise<FulfilResult> {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order?.userId || order.fulfilledAt) return null;
    const now = new Date();
    const claimed = await tx.order.updateMany({
      where: { id: orderId, fulfilledAt: null, status: { in: ["pending", "paid", "failed"] } },
      data: { status: "paid", paidAt: order.paidAt ?? now, fulfilledAt: now },
    });
    if (!claimed.count) return null;
    const userId = order.userId;
    // A late success after the checkout was marked failed: take the released credit again.
    if (order.status === "failed" && order.creditMinor > 0) {
      await tx.walletCredit.create({ data: { userId, amountKobo: -order.creditMinor, reason: "purchase", referenceId: orderId } });
    }
    await lockWallet(tx, userId);
    const kind = order.kind as OrderKind;
    const items = order.items as unknown as OrderItem[];
    let paidTier = true;

    if (kind === "package" || kind === "bundle" || kind === "group_convert") {
      for (const item of items) await grant(tx, userId, order.id, "package", item, "purchase");
      if (kind === "group_convert" && order.groupSeatId) await convertSeat(tx, order.groupSeatId);
    } else if (kind === "topup") {
      for (const item of items) await grant(tx, userId, order.id, "topup", item, "topup");
    } else if (kind === "group_seat") {
      // Coins arrive when the seat is activated; until then the tier does not change.
      paidTier = await seatPaid(tx, order);
    } else if (kind === "subscription") {
      await startSubscription(tx, userId, order.id, items[0], now);
    }

    if (paidTier) {
      await tx.user.update({ where: { id: userId }, data: { plan: "paid", lastActiveAt: now } });
    }
    if (kind === "package" || kind === "bundle") await recordReferralPurchase(tx, order);
    log("order_fulfilled", { orderId, kind });
    return { kind, coins: order.coins };
  }, TX_OPTIONS);
}

async function grant(tx: Prisma.TransactionClient, userId: string, orderId: string, type: "package" | "topup", item: OrderItem, reason: "purchase" | "topup") {
  const entitlement = await tx.entitlement.create({ data: { userId, type, packageId: item.packageId, coinsGranted: item.coins, orderId, status: "active" } });
  await creditCoins(tx, userId, item.coins, { action: reason, reason, entitlementId: entitlement.id, referenceId: orderId, note: item.packageId });
}

async function convertSeat(tx: Prisma.TransactionClient, groupSeatId: string) {
  await tx.groupSeat.updateMany({ where: { id: groupSeatId, status: { in: ["paid", "late", "pending"] } }, data: { status: "converted" } });
  await tx.entitlement.updateMany({ where: { groupSeatId, status: "pending" }, data: { status: "converted" } });
}

/** First payment of an international monthly plan: the plan starts now with a full monthly pool. */
async function startSubscription(tx: Prisma.TransactionClient, userId: string, orderId: string, item: OrderItem, now: Date) {
  const end = addMonths(now, 1);
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const live = await tx.subscription.findMany({ where: { userId, status: { in: ["active", "attention"] } }, select: { id: true } });
  if (live.length) await tx.subscription.updateMany({ where: { id: { in: live.map((s) => s.id) } }, data: { status: "expired" } });
  const subscription = await tx.subscription.create({
    data: { userId, packageId: item.packageId, processor: "flutterwave", status: "active", customerEmail: user.email, startsAt: now, currentPeriodEnd: end },
  });
  await tx.payment.updateMany({ where: { orderId }, data: { subscriptionId: subscription.id } });
  const entitlement = await tx.entitlement.create({
    data: { userId, type: "subscription", packageId: item.packageId, coinsGranted: item.coins, orderId, subscriptionId: subscription.id, status: "active" },
  });
  await resetMonthlyPool(tx, userId, item.coins, end, { referenceId: orderId, entitlementId: entitlement.id });
  await tx.user.update({ where: { id: userId }, data: { planStatus: "active", planRenewsAt: end, graceUntil: null, lapsedAt: null, retentionNotice: null } });
}

/** A monthly renewal: a new period with a fresh pool (unused monthly coins do not roll over). */
export async function renewSubscription(subscriptionId: string, payment: { reference: string; amountMinor: number; vatMinor: number; currency: string; processorTxId: string; paidAt: Date }) {
  return db.$transaction(async (tx) => {
    const subscription = await tx.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    try {
      await tx.payment.create({
        data: {
          userId: subscription.userId,
          subscriptionId,
          reference: payment.reference,
          processor: subscription.processor,
          processorTxId: payment.processorTxId,
          amountMinor: payment.amountMinor,
          vatMinor: payment.vatMinor,
          currency: payment.currency,
          purpose: "renewal",
          status: "success",
          paidAt: payment.paidAt,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") return false;
      throw error;
    }
    const end = addMonths(payment.paidAt, 1);
    await tx.subscription.update({ where: { id: subscriptionId }, data: { status: "active", currentPeriodEnd: end } });
    await lockWallet(tx, subscription.userId);
    const entitlement = await tx.entitlement.findFirst({ where: { subscriptionId }, select: { id: true, coinsGranted: true } });
    await resetMonthlyPool(tx, subscription.userId, entitlement?.coinsGranted ?? 0, end, { referenceId: payment.reference, entitlementId: entitlement?.id });
    await tx.user.update({ where: { id: subscription.userId }, data: { plan: "paid", planStatus: "active", planRenewsAt: end, graceUntil: null, lapsedAt: null, retentionNotice: null } });
    log("renewal_applied", { subscriptionId });
    return true;
  }, TX_OPTIONS);
}
