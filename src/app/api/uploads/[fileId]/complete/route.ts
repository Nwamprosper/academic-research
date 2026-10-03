import { after } from "next/server";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { getCurrentUser } from "@/lib/session";
import { finaliseUpload, processProjectFile, UploadError } from "@/lib/uploads/service";

export const maxDuration = 300;

const E = UPLOADS_COPY.errors;
const NO_STORE = { "cache-control": "no-store" };

/** Called by the browser once its upload finished (or failed): verifies the file, then processes it in the background. */
export async function POST(_request: Request, ctx: RouteContext<"/api/uploads/[fileId]/complete">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: E.unauthorised }, { status: 401, headers: NO_STORE });
  const { fileId } = await ctx.params;
  try {
    const result = await finaliseUpload(fileId, { userId: user.id });
    if (result.process) after(() => processProjectFile(fileId));
    return Response.json({ status: result.process ? "processing" : result.status }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof UploadError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    console.error(JSON.stringify({ event: "upload.complete_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: E.uploadFailed }, { status: 500, headers: NO_STORE });
  }
}
