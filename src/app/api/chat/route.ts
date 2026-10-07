import { CHAT_COPY } from "@/lib/copy/chat";
import { chatIdentity } from "@/lib/chat/identity";
import { answer, chatState, type ChatEvent } from "@/lib/chat/service";
import { isEnabled } from "@/lib/flags";

export const runtime = "nodejs";
export const maxDuration = 60;

const NO_STORE = { "cache-control": "no-store" };

/** The open chat, messages left today and whether a proactive prompt applies. */
export async function GET(): Promise<Response> {
  if (!(await isEnabled("chatAssistant"))) return Response.json({ enabled: false }, { headers: NO_STORE });
  const identity = await chatIdentity();
  if (identity === null) {
    // A visitor without the cookie yet: an empty chat.
    return Response.json({ enabled: true, signedIn: false, conversationId: null, status: "bot", messages: [], remaining: null, proactive: false }, { headers: NO_STORE });
  }
  const state = await chatState(identity);
  return Response.json({ enabled: true, signedIn: Boolean(identity.userId), ...state }, { headers: NO_STORE });
}

/** Streams one reply as NDJSON events (`meta`, `delta`, `end`, `limit`, `error`). */
export async function POST(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "Unsupported" }, { status: 415 });
  const identity = await chatIdentity({ create: true });
  if (!identity) return Response.json({ error: CHAT_COPY.unavailable }, { status: 503, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { text?: unknown; page?: unknown; retry?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text : "";
  const page = typeof body?.page === "string" ? body.page.slice(0, 200) : null;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        await answer(identity, { text, page, retry: body?.retry === true }, emit);
      } catch (error) {
        console.error(JSON.stringify({ event: "chat.failed", error: error instanceof Error ? error.name : "UnknownError" }));
        emit({ type: "error", message: CHAT_COPY.error });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", ...NO_STORE } });
}
