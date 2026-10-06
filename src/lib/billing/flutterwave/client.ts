import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const BASE = "https://api.flutterwave.com/v3";
const TIMEOUT_MS = 20_000;

export class FlutterwaveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "FlutterwaveError";
  }
}

function secret(): string {
  return process.env.FLUTTERWAVE_SECRET_KEY?.trim() ?? "";
}

/** True when a secret key is set; without it Flutterwave is not offered at checkout. */
export function flutterwaveConfigured(): boolean {
  return secret().length > 0;
}

async function call<T>(method: "GET" | "POST" | "PUT", path: string, body?: object): Promise<T> {
  const key = secret();
  if (!key) throw new FlutterwaveError("Flutterwave is not configured", 0);
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const json = (await response.json().catch(() => null)) as { status?: string; message?: string; data?: T } | null;
  if (!response.ok || json?.status !== "success") throw new FlutterwaveError(json?.message ?? `Flutterwave ${response.status}`, response.status);
  return json.data as T;
}

/** Flutterwave amounts are in major units (naira, dollars); ours are in minor units. */
export const toMajor = (minor: number) => Math.round(minor) / 100;
export const toMinor = (major: number) => Math.round(major * 100);

export type FlutterwaveTransaction = {
  id: number;
  tx_ref: string;
  status: string;
  amount: number;
  currency: string;
  payment_type?: string;
  created_at?: string;
  customer?: { email?: string };
  card?: { first_6digits?: string; last_4digits?: string; expiry?: string; issuer?: string } | null;
  plan?: number | string | null;
  payment_plan?: number | string | null;
};

/** Hosted payment page; with `paymentPlan` the card is subscribed to the monthly plan. */
export function createPayment(input: {
  reference: string;
  amountMinor: number;
  currency: string;
  redirectUrl: string;
  email: string;
  name?: string | null;
  paymentPlan?: string | null;
  meta: Record<string, string>;
  title: string;
}) {
  return call<{ link: string }>("POST", "/payments", {
    tx_ref: input.reference,
    amount: toMajor(input.amountMinor),
    currency: input.currency,
    redirect_url: input.redirectUrl,
    customer: { email: input.email, ...(input.name ? { name: input.name } : {}) },
    ...(input.paymentPlan ? { payment_plan: input.paymentPlan } : {}),
    meta: input.meta,
    customizations: { title: input.title },
  });
}

export function verifyTransaction(id: number | string) {
  return call<FlutterwaveTransaction>("GET", `/transactions/${encodeURIComponent(String(id))}/verify`);
}

export function verifyByReference(reference: string) {
  return call<FlutterwaveTransaction>("GET", `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`);
}

export function refundTransaction(id: number | string, amountMinor?: number) {
  return call<{ status?: string }>("POST", `/transactions/${encodeURIComponent(String(id))}/refund`, amountMinor ? { amount: toMajor(amountMinor) } : {});
}

export type FlutterwavePlan = { id: number; name: string; amount: number; currency: string; interval: string };

export function createPaymentPlan(input: { name: string; amountMinor: number; currency: string }) {
  return call<FlutterwavePlan>("POST", "/payment-plans", { name: input.name, amount: toMajor(input.amountMinor), currency: input.currency, interval: "monthly" });
}

export type FlutterwaveSubscription = { id: number; status: string; plan: number; customer?: { customer_email?: string } };

export function listSubscriptions(email: string) {
  return call<FlutterwaveSubscription[]>("GET", `/subscriptions?email=${encodeURIComponent(email)}`);
}

export function cancelSubscription(id: number | string) {
  return call<unknown>("PUT", `/subscriptions/${encodeURIComponent(String(id))}/cancel`);
}

/** Flutterwave sends the secret hash set on the dashboard in the `verif-hash` header. */
export function validHash(header: string | null): boolean {
  const expected = process.env.FLUTTERWAVE_WEBHOOK_HASH?.trim() ?? "";
  if (!expected || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A stable card fingerprint for distinct-payer checks (Flutterwave has no card signature). */
export function cardFingerprint(tx: Pick<FlutterwaveTransaction, "card">): string | null {
  const card = tx.card;
  if (!card?.first_6digits || !card.last_4digits) return null;
  return createHash("sha256").update(`flw:${card.first_6digits}:${card.last_4digits}:${card.expiry ?? ""}:${card.issuer ?? ""}`).digest("hex").slice(0, 32);
}
