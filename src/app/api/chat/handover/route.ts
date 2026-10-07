import { CHAT_COPY } from "@/lib/copy/chat";
import { chatIdentity } from "@/lib/chat/identity";
import { handover } from "@/lib/chat/service";

export const runtime = "nodejs";

/** "Talk to a person": the chat becomes a ticket with the transcript and the context pack. */
export async function POST(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "Unsupported" }, { status: 415 });
  const identity = await chatIdentity({ create: true });
  if (!identity) return Response.json({ ok: false, error: CHAT_COPY.unavailable }, { status: 503 });
  const body = (await request.json().catch(() => null)) as { reason?: unknown; email?: unknown } | null;
  const result = await handover(identity, {
    reason: typeof body?.reason === "string" ? body.reason : null,
    email: typeof body?.email === "string" ? body.email.slice(0, 200) : null,
  });
  return Response.json(result, { status: result.ok ? 200 : 400, headers: { "cache-control": "no-store" } });
}
