import { after } from "next/server";
import { UPLOADS_COPY, uploadReasonMessage } from "@/lib/copy/uploads";
import { getCurrentUser } from "@/lib/session";
import { storageMode, writeBlob } from "@/lib/uploads/blob";
import { failPendingUpload, finaliseUpload, localUploadTarget, processProjectFile, UploadError } from "@/lib/uploads/service";
import { readCapped } from "@/lib/uploads/stream";

export const runtime = "nodejs";
export const maxDuration = 300;

const E = UPLOADS_COPY.errors;
const NO_STORE = { "cache-control": "no-store" };

function errorJson(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: NO_STORE });
}

/**
 * Local development storage only (no Blob token, not production): receives the raw file for the caller's
 * own pending upload, refuses anything over the declared size or the plan limit, stores it at the prepared
 * path, then runs the same verification as the complete call and processes the file in the background.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/uploads/[fileId]/local">): Promise<Response> {
  if (storageMode() !== "local") return errorJson(E.notSetUp, 404);
  const user = await getCurrentUser();
  if (!user) return errorJson(E.unauthorised, 401);
  const { fileId } = await ctx.params;

  try {
    const target = await localUploadTarget(user.id, fileId);
    const tooLarge = uploadReasonMessage("FILE_TOO_LARGE", E.invalidRequest);
    const declared = Number(request.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > target.maxBytes) {
      await failPendingUpload(user.id, target.fileId, tooLarge);
      return errorJson(tooLarge, 413);
    }
    if (!request.body) return errorJson(E.invalidRequest, 400);
    const bytes = await readCapped(request.body, target.maxBytes);
    if (!bytes) {
      await failPendingUpload(user.id, target.fileId, tooLarge);
      return errorJson(tooLarge, 413);
    }
    if (!bytes.byteLength) return errorJson(E.invalidRequest, 400);

    await writeBlob(target.pathname, bytes, target.contentType);
    const result = await finaliseUpload(target.fileId, { userId: user.id });
    if (result.process) after(() => processProjectFile(target.fileId));
    return Response.json({ status: result.process ? "processing" : result.status }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof UploadError) return errorJson(error.message, error.status);
    const exists = Boolean(error && typeof error === "object" && "code" in error && error.code === "EEXIST");
    if (exists) return errorJson(E.invalidRequest, 409);
    console.error(JSON.stringify({ event: "upload.local_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return errorJson(E.uploadFailed, 500);
  }
}
