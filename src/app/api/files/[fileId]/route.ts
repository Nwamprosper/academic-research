import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { blobConfigured, openBlob } from "@/lib/uploads/blob";
import { sanitiseName } from "@/lib/uploads/kinds";

const E = UPLOADS_COPY.errors;

function contentDisposition(name: string): string {
  return `attachment; filename="${sanitiseName(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Streams the owner's original file as a download. The private blob URL never leaves the server. */
export async function GET(_request: Request, ctx: RouteContext<"/api/files/[fileId]">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: E.unauthorised }, { status: 401 });
  const { fileId } = await ctx.params;
  const file = await db.projectFile.findFirst({
    where: { id: fileId, userId: user.id, NOT: { blobUrl: "" } },
    select: { originalName: true, mime: true, blobPath: true },
  });
  if (!file) return Response.json({ error: E.fileNotFound }, { status: 404 });
  if (!blobConfigured()) return Response.json({ error: E.notSetUp }, { status: 503 });

  try {
    const opened = await openBlob(file.blobPath);
    if (!opened) return Response.json({ error: E.fileNotFound }, { status: 404 });
    return new Response(opened.stream, {
      headers: {
        "content-type": file.mime,
        "content-length": String(opened.size),
        "content-disposition": contentDisposition(file.originalName),
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "file.download_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: E.downloadFailed }, { status: 502 });
  }
}
