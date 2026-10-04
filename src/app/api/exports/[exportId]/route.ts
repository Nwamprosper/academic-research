import { EXPORT_COPY } from "@/lib/copy/export";
import { contentDisposition } from "@/lib/export/download";
import { findDownloadableExport } from "@/lib/export/queries";
import { getCurrentUser } from "@/lib/session";
import { blobConfigured, openBlob } from "@/lib/uploads/blob";

const E = EXPORT_COPY.errors;

/** Streams the owner's stored export (PDF or Word) as a download. The private blob URL never leaves the server. */
export async function GET(_request: Request, ctx: RouteContext<"/api/exports/[exportId]">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: E.unauthorised }, { status: 401 });
  const { exportId } = await ctx.params;
  const found = await findDownloadableExport(user.id, exportId);
  if (!found) return Response.json({ error: E.expired }, { status: 404 });
  if (!blobConfigured()) return Response.json({ error: E.unavailable }, { status: 503 });

  try {
    const opened = await openBlob(found.blobPath);
    if (!opened) return Response.json({ error: E.expired }, { status: 404 });
    return new Response(opened.stream, {
      headers: {
        "content-type": found.contentType,
        "content-length": String(opened.size),
        "content-disposition": contentDisposition(found.filename),
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "export.download_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: E.downloadFailed }, { status: 502 });
  }
}
