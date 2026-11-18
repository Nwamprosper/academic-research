import "server-only";
import { raiseAlert } from "@/lib/admin/alerts";
import { sendPaymentThanksEmail } from "@/lib/email/send";
import { db } from "@/lib/db";
import { renewSubscription, settlePayment, type SettleResult } from "../fulfil";
import { graceEnd } from "../payment-state";
import { cardFingerprint, listSubscriptions, toMinor, verifyTransaction, type FlutterwaveTransaction } from "./client";
import { matchRenewal } from "./match";

function log(event: string, detail: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ event: `flutterwave.${event}`, ...detail }));
}

async function alert(input: Parameters<typeof raiseAlert>[0]) {
  await raiseAlert(input).catch((error) => log("alert_failed", { error: error instanceof Error ? error.message : "UnknownError" }));
}

function normalise(status: string): "success" | "failed" | "abandoned" | "pending" {
  const s = status.toLowerCase();
  if (s === "successful" || s === "success") return "success";
  if (s === "cancelled") return "abandoned";
  if (s === "failed") return "failed";
  return "pending";
}

/**
 * A verified Flutterwave transaction. Our checkouts are matched by tx_ref; anything else with a payment
 * plan is a monthly renewal, matched by the customer's email and the payment plan (see `matchRenewal`).
 */
export async function applyFlutterwaveTransaction(tx: FlutterwaveTransaction): Promise<SettleResult> {
  const ours = await db.payment.findUnique({ where: { reference: tx.tx_ref }, select: { id: true, order: { select: { kind: true, userId: true } } } });
  if (ours) {
    const result = await settlePayment({
      reference: tx.tx_ref,
      processor: "flutterwave",
      status: normalise(tx.status),
      amountMinor: toMinor(tx.amount),
      currency: tx.currency,
      processorTxId: String(tx.id),
      channel: tx.payment_type ?? null,
      payerFingerprint: cardFingerprint(tx),
      paidAt: tx.created_at ? new Date(tx.created_at) : new Date(),
    });
    if (result.status === "applied" && ours.order?.kind === "subscription" && ours.order.userId) await linkSubscription(ours.order.userId);
    return result;
  }
  return applyRenewal(tx);
}

/** Stores Flutterwave's subscription id on the plan started at checkout (needed to cancel it). */
async function linkSubscription(userId: string) {
  const subscription = await db.subscription.findFirst({ where: { userId, status: "active", processorSubscriptionId: null }, orderBy: { startsAt: "desc" } });
  if (!subscription?.customerEmail) return;
  try {
    const plan = await db.packageConfig.findUnique({ where: { id: subscription.packageId }, select: { processorPlanId: true } });
    const found = (await listSubscriptions(subscription.customerEmail)).find((s) => String(s.plan) === plan?.processorPlanId && s.status === "active");
    if (found) await db.subscription.update({ where: { id: subscription.id }, data: { processorSubscriptionId: String(found.id), processorPlanId: String(found.plan) } });
  } catch (error) {
    log("link_failed", { error: error instanceof Error ? error.message : "UnknownError" });
  }
}

async function applyRenewal(tx: FlutterwaveTransaction): Promise<SettleResult> {
  const email = tx.customer?.email?.toLowerCase();
  const rawPlan = tx.payment_plan ?? tx.plan;
  if (!email || rawPlan == null) return { status: "ignored" };
  const planId = String(rawPlan);
  const status = normalise(tx.status);
  const [candidates, planPackages] = await Promise.all([
    db.subscription.findMany({
      where: { customerEmail: { equals: email, mode: "insensitive" }, processor: "flutterwave", status: { in: ["active", "attention", "cancelled"] } },
      orderBy: { startsAt: "desc" },
      select: { id: true, userId: true, packageId: true, processorPlanId: true },
    }),
    db.packageConfig.findMany({ where: { processorPlanId: planId }, select: { id: true } }),
  ]);
  const match = matchRenewal(candidates, planId, planPackages.map((p) => p.id));
  const detail = { txId: tx.id, planId, email, amount: tx.amount, currency: tx.currency };
  if (!match) {
    log("renewal_unmatched", { tx: tx.id, candidates: candidates.length });
    if (status === "success") {
      await alert({ type: "payment", severity: "critical", title: `A Flutterwave renewal (transaction ${tx.id}) could not be matched to a plan`, dedupeKey: `renewal-unmatched:${tx.id}`, data: detail });
    }
    return { status: "ignored" };
  }
  const subscription = candidates.find((c) => c.id === match.subscriptionId)!;
  if (!match.exact && status === "success") {
    log("renewal_inexact", { tx: tx.id, subscriptionId: subscription.id });
    await alert({ type: "payment", severity: "warning", title: `A Flutterwave renewal (transaction ${tx.id}) was matched by email only`, dedupeKey: `renewal-inexact:${tx.id}`, data: { ...detail, subscriptionId: subscription.id } });
  }
  if (status === "failed") {
    await db.subscription.update({ where: { id: subscription.id }, data: { status: "attention" } });
    await db.user.updateMany({ where: { id: subscription.userId, planStatus: "active" }, data: { planStatus: "grace", graceUntil: graceEnd(new Date()) } });
    return { status: "failed" };
  }
  if (status !== "success") return { status: "pending" };
  const amountMinor = toMinor(tx.amount);
  if (subscription.packageId === "intl_pro" && planPackages.some((p) => p.id === "intl_pro")) {
    // On the current fixed-price Pro plan the charge must equal the plan price exactly.
    const pro = await db.packageConfig.findUnique({ where: { id: "intl_pro" }, select: { priceMinor: true, currency: true } });
    if (!pro || amountMinor !== pro.priceMinor || tx.currency.toUpperCase() !== pro.currency) {
      log("renewal_amount_mismatch", { tx: tx.id, expected: pro?.priceMinor, got: amountMinor });
      await alert({ type: "payment", severity: "critical", title: `A Pro renewal (transaction ${tx.id}) did not match the plan price`, dedupeKey: `renewal-mismatch:${tx.id}`, data: detail });
      return { status: "failed" };
    }
  }
  const applied = await renewSubscription(subscription.id, {
    reference: `flw_${tx.id}`,
    amountMinor,
    vatMinor: 0,
    currency: tx.currency,
    processorTxId: String(tx.id),
    paidAt: tx.created_at ? new Date(tx.created_at) : new Date(),
  });
  return { status: applied ? "applied" : "already", kind: "subscription" };
}

/** One webhook event, re-verified with Flutterwave by transaction id (the payload is never trusted). */
export async function applyFlutterwaveEvent(event: string, data: { id?: number; tx_ref?: string; status?: string; customer?: { email?: string } }): Promise<void> {
  const key = `flutterwave:${event}:${data.id ?? data.tx_ref ?? ""}`.slice(0, 200);
  if (await db.webhookEvent.findUnique({ where: { eventKey: key } })) return;
  if (event === "charge.completed" && data.id != null) {
    const tx = await verifyTransaction(data.id);
    const result = await applyFlutterwaveTransaction(tx);
    if (normalise(tx.status) === "success" && (result.status === "applied" || result.status === "already")) await sendPaymentThanksEmail(tx);
    // Still pending: leave the event unrecorded so the later event for the same transaction is not skipped.
    if (result.status === "pending") return;
  } else if (event === "subscription.cancelled" && data.customer?.email) {
    await db.subscription.updateMany({
      where: { customerEmail: { equals: data.customer.email, mode: "insensitive" }, processor: "flutterwave", status: { in: ["active", "attention"] } },
      data: { status: "cancelled", cancelledAt: new Date() },
    });
  }
  try {
    await db.webhookEvent.create({ data: { processor: "flutterwave", eventKey: key, event } });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error;
  }
}
