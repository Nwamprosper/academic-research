import "server-only";

const BASE = "https://api.paystack.co";
const TIMEOUT_MS = 20_000;

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PaystackError";
  }
}

export function paystackSecret(): string {
  return process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";
}

/** True when a secret key is set; without it Paystack is not offered at checkout. */
export function paystackConfigured(): boolean {
  return paystackSecret().length > 0;
}

async function call<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const secret = paystackSecret();
  if (!secret) throw new PaystackError("Paystack is not configured", 0);
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const json = (await response.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!response.ok || !json?.status) throw new PaystackError(json?.message ?? `Paystack ${response.status}`, response.status);
  return json.data as T;
}

export type PaystackTransaction = {
  id?: number;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  channel?: string;
  paid_at?: string | null;
  paidAt?: string | null;
  customer?: { email?: string; customer_code?: string };
  /** `signature` identifies the card or account across customers (distinct payers in groups). */
  authorization?: { signature?: string | null; channel?: string };
  metadata?: Record<string, unknown> | string | null;
};

/** A one-off charge (packages, bundles, top-ups, group seats and conversions). */
export function initializeTransaction(input: { email: string; amountMinor: number; currency: string; reference: string; callbackUrl: string; metadata: Record<string, string> }) {
  return call<{ authorization_url: string; access_code: string; reference: string }>("POST", "/transaction/initialize", {
    email: input.email,
    amount: input.amountMinor,
    currency: input.currency,
    reference: input.reference,
    callback_url: input.callbackUrl,
    metadata: input.metadata,
  });
}

export function verifyTransaction(reference: string) {
  return call<PaystackTransaction>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
}

/** Full or partial refund of a successful charge (amount in minor units; omit for the full amount). */
export function refundTransaction(reference: string, amountMinor?: number) {
  return call<{ status?: string }>("POST", "/refund", { transaction: reference, ...(amountMinor ? { amount: amountMinor } : {}) });
}
