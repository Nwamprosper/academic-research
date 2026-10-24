import { after } from "next/server";
import { advanceOnce, continueDocument } from "@/lib/full-document/runner";
import { ADVANCE_HEADER, verifyAdvanceToken } from "@/lib/full-document/schedule";

export const runtime = "nodejs";
export const maxDuration = 300;

const NO_STORE = { "cache-control": "no-store" };

/**
 * Internal: runs one segment of a full document after answering 202, then requests the next segment as a
 * new invocation. Signed by `requestAdvance` (see src/lib/full-document/schedule.ts).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/documents/[id]/advance">): Promise<Response> {
  const { id } = await ctx.params;
  if (!verifyAdvanceToken(id, request.headers.get(ADVANCE_HEADER))) {
    return Response.json({ error: "Unauthorised" }, { status: 401, headers: NO_STORE });
  }
  after(async () => {
    try {
      const result = await advanceOnce(id);
      // No local fallback here: this invocation has spent its time. A lost hand-off is counted and retried by the recovery sweep.
      if (result.continue) await continueDocument(id, { fallback: "none" });
    } catch (error) {
      console.error(JSON.stringify({ event: "full_document.advance_failed", documentId: id, error: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) }));
    }
  });
  return Response.json({ accepted: true }, { status: 202, headers: NO_STORE });
}
