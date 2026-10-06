import { applyFlutterwaveEvent } from "@/lib/billing/flutterwave/apply";
import { validHash } from "@/lib/billing/flutterwave/client";

export const runtime = "nodejs";
export const maxDuration = 30;

const NO_STORE = { "cache-control": "no-store" };

/** Flutterwave events, authenticated by the secret hash in `verif-hash`. A 500 makes Flutterwave retry. */
export async function POST(request: Request): Promise<Response> {
  if (!validHash(request.headers.get("verif-hash"))) {
    return Response.json({ error: "Invalid signature" }, { status: 401, headers: NO_STORE });
  }
  let body: { event?: string; data?: Record<string, unknown>; "event.type"?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400, headers: NO_STORE });
  }
  const event = body.event ?? body["event.type"];
  if (!event || !body.data) return Response.json({ ok: true }, { headers: NO_STORE });
  try {
    await applyFlutterwaveEvent(event, body.data as Parameters<typeof applyFlutterwaveEvent>[1]);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error(JSON.stringify({ event: "flutterwave.webhook_failed", type: event, error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: "Not processed" }, { status: 500, headers: NO_STORE });
  }
}
