import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { applyFlutterwaveTransaction } from "@/lib/billing/flutterwave/apply";
import { flutterwaveConfigured, verifyByReference } from "@/lib/billing/flutterwave/client";
import { formatResetDate } from "@/lib/billing/format";
import { fulfilOrder } from "@/lib/billing/fulfil";
import { RECONCILE_AFTER_MS } from "@/lib/billing/payment-state";
import { applyPaystackTransaction } from "@/lib/billing/paystack/apply";
import { paystackConfigured, verifyTransaction } from "@/lib/billing/paystack/client";
import { refundOrder, type RefundOutcome } from "@/lib/billing/refunds";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmail } from "@/lib/email";
import { recordAudit } from "./audit";
import { watDayKey, watDays, type DateRange } from "./range";

type Admin = { id: string; email: string | null };
export const ORDERS_PAGE_SIZE = 25;

export async function listOrders({ status, q, range, page }: { status: string; q: string; range: DateRange; page: number }) {
  const where: Prisma.OrderWhereInput = { createdAt: { gte: range.from, lte: range.to } };
  if (status) where.status = status;
  if (q) where.OR = [{ id: q }, { userId: q }, { payments: { some: { reference: q } } }, { user: { email: { contains: q, mode: "insensitive" } } }];
  const rows = await db.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * ORDERS_PAGE_SIZE,
    take: ORDERS_PAGE_SIZE + 1,
    select: { id: true, kind: true, status: true, totalMinor: true, currency: true, coins: true, processor: true, createdAt: true, fulfilledAt: true, user: { select: { email: true } } },
  });
  return { rows: rows.slice(0, ORDERS_PAGE_SIZE), hasNext: rows.length > ORDERS_PAGE_SIZE };
}

export async function orderDetail(id: string) {
  const order = await db.order.findUnique({
    where: { id },
    include: {
      payments: { orderBy: { createdAt: "desc" } },
      entitlements: { select: { id: true, type: true, packageId: true, coinsGranted: true, status: true } },
      user: { select: { id: true, email: true } },
      group: { select: { id: true, code: true, status: true } },
    },
  });
  if (!order) return null;
  const ledger = await db.coinLedger.findMany({ where: { referenceId: id }, orderBy: { createdAt: "asc" }, select: { id: true, action: true, reason: true, coins: true, createdAt: true } });
  return { ...order, ledger };
}

/** Problems a missed webhook or an interrupted fulfilment can leave behind. */
export async function reconciliation() {
  const stale = new Date(Date.now() - RECONCILE_AFTER_MS);
  const [pending, unfulfilled, mismatched] = await Promise.all([
    db.payment.findMany({
      where: { status: "pending", createdAt: { lte: stale } },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: { id: true, reference: true, processor: true, amountMinor: true, currency: true, createdAt: true, orderId: true },
    }),
    db.order.findMany({
      where: { status: "paid", fulfilledAt: null },
      take: 50,
      select: { id: true, kind: true, totalMinor: true, currency: true, paidAt: true },
    }),
    db.payment.findMany({
      where: { status: "success", order: { status: { notIn: ["paid", "refunded"] } } },
      take: 50,
      select: { id: true, reference: true, amountMinor: true, currency: true, orderId: true, order: { select: { status: true } } },
    }),
  ]);
  return { pending, unfulfilled, mismatched };
}

/** Asks the processor about one payment and applies the answer (settling and fulfilling at most once). */
export async function recheckPayment(admin: Admin, paymentId: string): Promise<string> {
  const payment = await db.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return "not_found";
  let status = "unavailable";
  try {
    if (payment.processor === "paystack" && paystackConfigured()) {
      status = (await applyPaystackTransaction(await verifyTransaction(payment.reference))).status;
    } else if (payment.processor === "flutterwave" && flutterwaveConfigured()) {
      status = (await applyFlutterwaveTransaction(await verifyByReference(payment.reference))).status;
    }
  } catch {
    status = "not_found_at_processor";
  }
  await recordAudit(admin, { action: "payment.recheck", targetType: "payment", targetId: paymentId, before: { status: payment.status }, after: { result: status } });
  return status;
}

/** Re-runs fulfilment for a paid order; does nothing if it was already delivered. */
export async function refulfil(admin: Admin, orderId: string, reason: string): Promise<boolean> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { status: true, fulfilledAt: true, payments: { where: { status: "success" }, select: { id: true } }, processor: true } });
  if (!order || order.fulfilledAt) return false;
  if (order.payments.length === 0 && order.processor !== "credit") return false;
  const result = await fulfilOrder(orderId);
  await recordAudit(admin, { action: "order.refulfil", targetType: "order", targetId: orderId, before: { status: order.status }, after: { fulfilled: Boolean(result) }, reason });
  return Boolean(result);
}

export async function adminRefund(admin: Admin, orderId: string, reason: string): Promise<RefundOutcome> {
  const before = await db.order.findUnique({ where: { id: orderId }, select: { status: true, totalMinor: true, currency: true } });
  const result = await refundOrder(orderId, `admin:${admin.id}:${reason}`.slice(0, 80));
  await recordAudit(admin, {
    action: "order.refund",
    targetType: "order",
    targetId: orderId,
    before,
    after: result.ok ? { status: "refunded", coinsRemoved: result.coinsRemoved } : { error: result.error },
    reason,
  });
  return result;
}

export async function failedInsights(range: DateRange) {
  const where = { status: { in: ["failed", "abandoned"] }, createdAt: { gte: range.from, lte: range.to } };
  const [byProcessor, byChannel, rows, success] = await Promise.all([
    db.payment.groupBy({ by: ["processor", "status"], where, _count: { _all: true } }),
    db.payment.groupBy({ by: ["channel"], where, _count: { _all: true } }),
    db.payment.findMany({ where, select: { createdAt: true, userId: true, amountMinor: true, currency: true }, take: 20_000 }),
    db.payment.count({ where: { status: { in: ["success", "refunded"] }, createdAt: { gte: range.from, lte: range.to } } }),
  ]);
  const days = watDays(range.from, range.to);
  const idx = new Map(days.map((d, i) => [d, i]));
  const daily = days.map(() => 0);
  const perUser = new Map<string, number>();
  for (const r of rows) {
    const i = idx.get(watDayKey(r.createdAt));
    if (i !== undefined) daily[i] += 1;
    if (r.userId) perUser.set(r.userId, (perUser.get(r.userId) ?? 0) + 1);
  }
  const repeat = [...perUser.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const failed = rows.length;
  return {
    failed,
    success,
    failRate: failed + success > 0 ? Math.round((failed / (failed + success)) * 1000) / 10 : null,
    byProcessor: byProcessor.map((r) => ({ label: `${r.processor} · ${r.status}`, value: r._count._all })),
    byChannel: byChannel.map((r) => ({ label: r.channel ?? "unknown", value: r._count._all })),
    days,
    daily,
    repeat,
  };
}

export async function subscriptionsOverview() {
  const soon = new Date(Date.now() + 7 * 86_400_000);
  const [counts, renewing, attention] = await Promise.all([
    db.subscription.groupBy({ by: ["status"], _count: { _all: true } }),
    db.subscription.findMany({
      where: { status: "active", currentPeriodEnd: { lte: soon, gte: new Date() } },
      orderBy: { currentPeriodEnd: "asc" },
      take: 50,
      select: { id: true, packageId: true, currentPeriodEnd: true, userId: true, user: { select: { email: true } } },
    }),
    db.subscription.findMany({
      where: { status: "attention" },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, packageId: true, currentPeriodEnd: true, userId: true, user: { select: { email: true, graceUntil: true } } },
    }),
  ]);
  return { counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Record<string, number>, renewing, attention };
}

/** A reminder that a dollar plan renews soon or needs a new card. */
export async function sendRenewalReminder(admin: Admin, subscriptionId: string): Promise<boolean> {
  const sub = await db.subscription.findUnique({ where: { id: subscriptionId }, select: { status: true, currentPeriodEnd: true, user: { select: { email: true, graceUntil: true } } } });
  if (!sub?.user.email || !emailConfigured()) return false;
  const base = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
  const date = sub.currentPeriodEnd ? formatResetDate(sub.currentPeriodEnd.toISOString()) : "";
  const attention = sub.status === "attention";
  const subject = attention ? "Your Academic Research plan needs attention" : "Your Academic Research plan renews soon";
  const body = attention
    ? `We could not take your latest monthly payment. Your plan stays available until ${sub.user.graceUntil ? formatResetDate(sub.user.graceUntil.toISOString()) : "the end of the grace period"}. Please update your payment details on the Billing page: ${base}/billing`
    : `Your monthly plan renews on ${date}. No action is needed. You can manage or cancel your plan on the Billing page: ${base}/billing`;
  await sendPlainEmail(sub.user.email, subject, body);
  await recordAudit(admin, { action: "subscription.reminder", targetType: "subscription", targetId: subscriptionId, after: { kind: attention ? "attention" : "renewal" } });
  return true;
}
