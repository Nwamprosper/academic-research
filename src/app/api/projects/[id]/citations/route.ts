import { EXPORT_COPY } from "@/lib/copy/export";
import { createCitationExport } from "@/lib/export/citation-service";
import { contentDisposition } from "@/lib/export/download";
import { ExportError } from "@/lib/export/service";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

type Context = { params: Promise<{ id: string }> };

/**
 * Downloads a citation file (Pro). Query: `format=bib|ris`, and `outputId` for one output's cited sources
 * (otherwise the project's picked papers). Errors: `{ error, reason? }` (402 with `reason` on other plans).
 */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: EXPORT_COPY.errors.unauthorised }, { status: 401, headers: HEADERS });
  const { id: projectId } = await params;
  const url = new URL(request.url);
  try {
    const file = await createCitationExport(user.id, { projectId, format: url.searchParams.get("format"), outputId: url.searchParams.get("outputId") });
    return new Response(file.body, { headers: { ...HEADERS, "content-type": file.contentType, "content-disposition": contentDisposition(file.filename) } });
  } catch (error) {
    if (error instanceof ExportError) {
      return Response.json({ error: error.message, ...(error.reason ? { reason: error.reason } : {}) }, { status: error.status, headers: HEADERS });
    }
    console.error(JSON.stringify({ event: "citations.export_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: EXPORT_COPY.errors.failed }, { status: 500, headers: HEADERS });
  }
}
