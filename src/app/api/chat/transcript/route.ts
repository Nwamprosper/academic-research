import { chatIdentity } from "@/lib/chat/identity";
import { transcript } from "@/lib/chat/service";

export const runtime = "nodejs";

/** The open chat as a plain-text download. */
export async function GET(): Promise<Response> {
  const identity = await chatIdentity();
  const text = identity ? await transcript(identity) : null;
  if (!text) return new Response("Not found", { status: 404 });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(text, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": `attachment; filename="chat-transcript-${date}.txt"`,
      "cache-control": "no-store",
    },
  });
}
