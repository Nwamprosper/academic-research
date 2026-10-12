import "server-only";
import { db } from "@/lib/db";
import { refreshGroup } from "@/lib/groups/service";
import { getPricing } from "./config";
import { refundTransaction as refundFlutterwave } from "./flutterwave/client";
import { getWallet, lockWallet, writeLedger } from "./gate";
import { refundTransaction as refundPaystack } from "./paystack/client";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RefundOutcome = { ok: true; coinsRemoved: number } | { ok: false; error: "NOT_FOUND" | "NOT_PAID" | "PROCESSOR" | "WINDOW" };

/**
 * Refunds an order: the processor returns the money (or the wallet credit is given back), the entitlement
 * ends, unspent coins it granted are removed, the referral commission is voided and the tier is
 * recalculated. Coins already spent are not clawed back below zero.
 */
export async function refundOrder(orderId: string, note: string): Promise<RefundOutcome> {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { payments: { where: { status: "success" } } } });
  if (!order?.userId) return { ok: false, error: "NOT_FOUND" };
  if (order.status !== "paid") return { ok: false, error: "NOT_PAID" };
  const payment = order.payments[0];
  if (payment) {
    try {
      if (payment.processor === "paystack") await refundPaystack(payment.reference);
      else if (payment.processorTxId) await refundFlutterwave(payment.processorTxId);
    } catch (error) {
      console.error(JSON.stringify({ event: "billing.refund_failed", orderId, error: error instanceof Error ? error.message : "UnknownError" }));
      return { ok: false, error: "PROCESSOR" };
    }
  }
  const userId = order.userId;
  const removed = await db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({ where: { id: orderId, status: "paid" }, data: { status: "refunded", refundedAt: new Date() } });
    if (!moved.count) return 0;
    await tx.payment.updateMany({ where: { orderId, status: "success" }, data: { status: "refunded" } });
    if (order.creditMinor > 0) await tx.walletCredit.create({ data: { userId, amountKobo: order.creditMinor, reason: "adjust", referenceId: `refund:${orderId}` } });
    const entitlements = await tx.entitlement.findMany({ where: { orderId, status: { in: ["active", "pending"] } } });
    const granted = entitlements.filter((e) => e.status === "active").reduce((sum, e) => sum + e.coinsGranted, 0);
    await tx.entitlement.updateMany({ where: { orderId }, data: { status: "refunded" } });
    if (order.groupSeatId) await tx.groupSeat.updateMany({ where: { id: order.groupSeatId }, data: { status: "refunded" } });
    await tx.referral.updateMany({ where: { orderId, status: { in: ["pending", "signed_up"] } }, data: { status: "void", voidReason: "refunded" } });
    // Commission already credited (refund after the window) is taken back; it also leaves the withdrawable balance.
    const credited = await tx.referral.findMany({ where: { orderId, status: "credited" }, select: { id: true, referrerId: true, commissionKobo: true } });
    for (const referral of credited) {
      const voided = await tx.referral.updateMany({ where: { id: referral.id, status: "credited" }, data: { status: "void", voidReason: "refunded" } });
      if (voided.count && referral.commissionKobo > 0) {
        await tx.walletCredit.create({ data: { userId: referral.referrerId, amountKobo: -referral.commissionKobo, reason: "referral_reversal", referenceId: referral.id } });
      }
    }

    await lockWallet(tx, userId);
    const loaded = await getWallet(userId, tx);
    const take = Math.min(granted, loaded.state.balance);
    if (take > 0) {
      const next = { ...loaded.state, balance: loaded.state.balance - take };
      await tx.coinWallet.update({ where: { userId }, data: next });
      await writeLedger(tx, userId, { action: "adjust", reason: "adjust", coins: -take, referenceId: orderId, note: `refund:${note}`.slice(0, 120) }, next);
    }
    const still = await tx.entitlement.findFirst({ where: { userId, status: "active", type: { in: ["package", "group_seat", "subscription"] } }, select: { id: true } });
    if (!still) await tx.user.update({ where: { id: userId }, data: { plan: "free" } });
    return take;
  });
  if (order.groupId) await refreshGroup(db, order.groupId);
  return { ok: true, coinsRemoved: removed };
}

/**
 * Refunded on request within the refund window: a paid seat in a group that expired under the minimum
 * (window from the group's end), or a seat paid after its group closed (window from the payment).
 */
export async function requestSeatRefund(userId: string, seatRowId: string): Promise<RefundOutcome> {
  const seat = await db.groupSeat.findUnique({ where: { id: seatRowId }, include: { group: true } });
  if (!seat || seat.userId !== userId || !seat.orderId) return { ok: false, error: "NOT_FOUND" };
  const late = seat.status === "late";
  if (!late && (seat.status !== "paid" || seat.group.status !== "expired")) return { ok: false, error: "NOT_PAID" };
  const { refundWindowDays } = await getPricing();
  const from = late ? (seat.paidAt ?? seat.updatedAt) : seat.group.expiresAt;
  if (Date.now() > from.getTime() + refundWindowDays * DAY_MS) return { ok: false, error: "WINDOW" };
  return refundOrder(seat.orderId, late ? "group_late" : "group_expired");
}
