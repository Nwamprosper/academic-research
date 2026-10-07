import { chatIdentity } from "@/lib/chat/identity";
import { rateConversation, rateMessage } from "@/lib/chat/service";

export const runtime = "nodejs";

/** Thumbs on a reply (`messageId`, `helpful`) or the end-of-chat rating (`satisfaction` 1 to 5). */
export async function POST(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "Unsupported" }, { status: 415 });
  const identity = await chatIdentity();
  if (!identity) return Response.json({ ok: false }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { messageId?: unknown; helpful?: unknown; satisfaction?: unknown } | null;
  let ok = false;
  if (typeof body?.messageId === "string" && typeof body.helpful === "boolean") ok = await rateMessage(identity, body.messageId, body.helpful);
  else if (typeof body?.satisfaction === "number") ok = await rateConversation(identity, body.satisfaction);
  return Response.json({ ok }, { status: ok ? 200 : 400 });
}
