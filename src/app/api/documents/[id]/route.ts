import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { getDocumentView, resumeStuckDocuments } from "@/lib/full-document/runner";
import { FINISHED_STATUSES } from "@/lib/full-document/types";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };

/** Progress of one full document for its owner (polled by the progress page). Picks up an interrupted segment. */
export async function GET(_request: Request, ctx: RouteContext<"/api/documents/[id]">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorised" }, { status: 401, headers: NO_STORE });
  const { id } = await ctx.params;
  let view = await getDocumentView(user.id, id);
  if (!view) return Response.json({ error: FULL_DOCUMENT_COPY.errors.notFound }, { status: 404, headers: NO_STORE });
  if (!FINISHED_STATUSES.has(view.status)) {
    const resumed = await resumeStuckDocuments(new Date(), { documentId: id }).catch((error) => {
      console.error(JSON.stringify({ event: "full_document.sweep_failed", documentId: id, error: error instanceof Error ? error.name : "UnknownError" }));
      return null;
    });
    if (resumed && resumed.retried + resumed.failed + resumed.continued + resumed.resumed + resumed.started > 0) view = (await getDocumentView(user.id, id)) ?? view;
  }
  // Chapter text travels only for a chapter waiting for approval; the rest is read from the page.
  const segments = view.segments.map((s) =>
    s.status === "awaiting_approval" ? s : { ...s, content: null, references: [] },
  );
  return Response.json({ ...view, segments }, { headers: NO_STORE });
}
