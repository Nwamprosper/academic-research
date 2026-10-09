import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { figureImage } from "@/lib/figures/service";
import { getCurrentUser } from "@/lib/session";
import { blobConfigured, openBlob } from "@/lib/uploads/blob";

const E = UPLOADS_COPY.errors;

/** Streams the owner's current figure image inline (for the project and document pages). Owner only. */
export async function GET(_request: Request, ctx: RouteContext<"/api/figures/[figureId]/image">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: E.unauthorised }, { status: 401 });
  const { figureId } = await ctx.params;
  if (!figureId || figureId.length > 40) return Response.json({ error: E.fileNotFound }, { status: 404 });
  const file = await figureImage(user.id, figureId);
  if (!file || (file.mime !== "image/png" && file.mime !== "image/jpeg")) return Response.json({ error: E.fileNotFound }, { status: 404 });
  if (!blobConfigured()) return Response.json({ error: E.notSetUp }, { status: 503 });

  try {
    const opened = await openBlob(file.blobPath);
    if (!opened) return Response.json({ error: E.fileNotFound }, { status: 404 });
    return new Response(opened.stream, {
      headers: {
        "content-type": file.mime,
        "content-length": String(opened.size),
        "content-disposition": "inline",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "figure.image_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: E.downloadFailed }, { status: 502 });
  }
}
