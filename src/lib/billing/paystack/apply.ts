import "server-only";
import { db } from "@/lib/db";
import { settlePayment, type SettleResult } from "../fulfil";
import type { PaystackTransaction } from "./client";

function normalise(status: string): "success" | "failed" | "abandoned" | "pending" {
  if (status === "success") return "success";
  if (status === "abandoned") return "abandoned";
  if (status === "failed" || status === "reversed") return "failed";
  return "pending";
}

/** A Paystack charge (return page verify, webhook or nightly reconcile), matched by our reference. */
export function applyPaystackTransaction(tx: PaystackTransaction): Promise<SettleResult> {
  return settlePayment({
    reference: tx.reference,
    processor: "paystack",
    status: normalise(tx.status),
    amountMinor: tx.amount,
    currency: tx.currency ?? "NGN",
    processorTxId: tx.id != null ? String(tx.id) : null,
    channel: tx.channel ?? null,
    payerFingerprint: tx.authorization?.signature ?? null,
    paidAt: new Date(tx.paid_at ?? tx.paidAt ?? Date.now()),
  });
}

export function eventKey(event: string, data: { reference?: string; id?: number }): string {
  return `paystack:${event}:${data.reference ?? String(data.id ?? "")}`.slice(0, 200);
}

/** One webhook event. Recorded only after it succeeds, so a failed run is retried by Paystack. */
export async function applyPaystackEvent(event: string, data: PaystackTransaction): Promise<void> {
  const key = eventKey(event, data);
  if (await db.webhookEvent.findUnique({ where: { eventKey: key } })) return;
  if (event === "charge.success") await applyPaystackTransaction(data);
  try {
    await db.webhookEvent.create({ data: { processor: "paystack", eventKey: key, event } });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error;
  }
}
