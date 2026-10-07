import { chatIdentity } from "@/lib/chat/identity";
import { clearChat } from "@/lib/chat/service";

export const runtime = "nodejs";

/** "Clear chat": closes the open conversation so the next message starts a new one. */
export async function POST(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "Unsupported" }, { status: 415 });
  const identity = await chatIdentity();
  if (identity) await clearChat(identity);
  return Response.json({ ok: true });
}
