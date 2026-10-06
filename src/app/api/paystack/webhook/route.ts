import { applyPaystackEvent } from "@/lib/billing/paystack/apply";
import { paystackSecret, type PaystackTransaction } from "@/lib/billing/paystack/client";
import { validSignature } from "@/lib/billing/paystack/signature";

export const runtime = "nodejs";
export const maxDuration = 30;

const NO_STORE = { "cache-control": "no-store" };

/** Paystack events, signed with the secret key over the raw body. A 500 makes Paystack retry. */
export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-paystack-signature"), paystackSecret())) {
    return Response.json({ error: "Invalid signature" }, { status: 401, headers: NO_STORE });
  }
  let body: { event?: string; data?: PaystackTransaction };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400, headers: NO_STORE });
  }
  if (!body.event || !body.data) return Response.json({ ok: true }, { headers: NO_STORE });
  try {
    await applyPaystackEvent(body.event, body.data);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error(JSON.stringify({ event: "paystack.webhook_failed", type: body.event, error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: "Not processed" }, { status: 500, headers: NO_STORE });
  }
}
