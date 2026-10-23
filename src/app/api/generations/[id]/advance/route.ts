import { after } from "next/server";
import { db } from "@/lib/db";
import { ADVANCE_HEADER, verifyAdvanceToken } from "@/lib/full-document/schedule";
import { runGeneration } from "@/lib/generation/pipeline";

export const runtime = "nodejs";
export const maxDuration = 300;

const NO_STORE = { "cache-control": "no-store" };

/**
 * Internal: runs one step of a generation after answering 202 (same pattern as the full document's advance
 * route). A step that runs out of time queues the next one itself; a step the platform cuts off is picked up
 * by the stale check and the watch. Signed by `requestAdvance` (src/lib/full-document/schedule.ts).
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  if (!verifyAdvanceToken(id, request.headers.get(ADVANCE_HEADER))) {
    return Response.json({ error: "Unauthorised" }, { status: 401, headers: NO_STORE });
  }
  after(async () => {
    try {
      const row = await db.generation.findUnique({ where: { id }, select: { userId: true, status: true } });
      if (row?.status === "pending") await runGeneration(id, row.userId, () => undefined);
    } catch (error) {
      console.error(JSON.stringify({ event: "generation.advance_failed", generationId: id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
  });
  return Response.json({ accepted: true }, { status: 202, headers: NO_STORE });
}
