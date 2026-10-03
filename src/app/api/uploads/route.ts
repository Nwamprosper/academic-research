import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { after } from "next/server";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { getCurrentUser } from "@/lib/session";
import { blobConfigured, storageMode } from "@/lib/uploads/blob";
import {
  authoriseUploadToken,
  finaliseUpload,
  isPrepareBody,
  listProjectFiles,
  parseClientPayload,
  prepareUpload,
  processProjectFile,
  storageSummary,
  UploadError,
} from "@/lib/uploads/service";

export const maxDuration = 300;

const E = UPLOADS_COPY.errors;
const NO_STORE = { "cache-control": "no-store" };

function errorResponse(error: unknown): Response {
  if (error instanceof UploadError) {
    return Response.json({ error: error.message, reason: error.reason }, { status: error.status, headers: NO_STORE });
  }
  console.error(JSON.stringify({ event: "upload.route_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  return Response.json({ error: E.uploadFailed }, { status: 500, headers: NO_STORE });
}

/** The signed-in user's files for one project (`?projectId=`), with storage, for polling. */
export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: E.unauthorised }, { status: 401, headers: NO_STORE });
  const projectId = new URL(request.url).searchParams.get("projectId");
  if (!projectId) return Response.json({ error: E.invalidRequest }, { status: 400, headers: NO_STORE });
  const [files, storage] = await Promise.all([listProjectFiles(user.id, projectId), storageSummary(user.id)]);
  return Response.json({ files, storage }, { headers: NO_STORE });
}

/**
 * Three request types share this endpoint:
 * - `prepare` (ours): checks and a pending row, returns the path the upload must use and the storage mode
 *   (in local development storage the browser then posts the bytes to `/api/uploads/[fileId]/local`);
 * - `blob.generate-client-token` (from `upload()` in the browser): token bound to that pending row;
 * - `blob.upload-completed` (Blob webhook, signed; deployed only): finalises like the client's complete call.
 */
export async function POST(request: Request): Promise<Response> {
  if (!blobConfigured()) return Response.json({ error: E.notSetUp }, { status: 503, headers: NO_STORE });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: E.invalidRequest }, { status: 400, headers: NO_STORE });
  }

  try {
    if (isPrepareBody(body)) {
      const user = await getCurrentUser();
      if (!user) return Response.json({ error: E.unauthorised }, { status: 401, headers: NO_STORE });
      return Response.json(await prepareUpload(user.id, body), { headers: NO_STORE });
    }
    if (storageMode() !== "blob") return Response.json({ error: E.notSetUp }, { status: 503, headers: NO_STORE });

    const typed = body as HandleUploadBody;
    if (typed?.type === "blob.generate-client-token") {
      const user = await getCurrentUser();
      if (!user) return Response.json({ error: E.unauthorised }, { status: 401, headers: NO_STORE });
      const result = await handleUpload({
        request,
        body: typed,
        onBeforeGenerateToken: (pathname, clientPayload) => authoriseUploadToken(user.id, pathname, clientPayload),
        onUploadCompleted: async () => {},
      });
      return Response.json(result, { headers: NO_STORE });
    }

    const result = await handleUpload({
      request,
      body: typed,
      onBeforeGenerateToken: async () => {
        throw new UploadError(E.invalidRequest, 400);
      },
      onUploadCompleted: async ({ tokenPayload }) => {
        const fileId = parseClientPayload(tokenPayload ?? null);
        if (!fileId) return;
        const finalised = await finaliseUpload(fileId);
        if (finalised.process) after(() => processProjectFile(fileId));
      },
    });
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error);
  }
}
