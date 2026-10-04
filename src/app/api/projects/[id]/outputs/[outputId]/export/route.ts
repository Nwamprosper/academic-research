import { EXPORT_COPY } from "@/lib/copy/export";
import { createExport, ExportError } from "@/lib/export/service";
import { getCurrentUser } from "@/lib/session";
import { contentDisposition } from "@/lib/export/download";

export const runtime = "nodejs";
export const maxDuration = 300;

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

type Context = { params: Promise<{ id: string; outputId: string }> };

/**
 * Exports a finished output. Body `{ style?: "apa" | "harvard", format?: "pdf" | "docx" }` (defaults: the
 * project's reference style, PDF). With a Blob store: `{ exportId }` (download from GET /api/exports/[exportId]).
 * Without one: the file itself. Errors: `{ error, reason? }` (402 with `reason` when the plan does not allow it).
 */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: EXPORT_COPY.errors.unauthorised }, { status: 401, headers: HEADERS });
  const { id: projectId, outputId } = await params;
  const body = (await request.json().catch(() => null)) as { style?: unknown; format?: unknown } | null;

  try {
    const result = await createExport(user.id, { projectId, outputId, style: body?.style, format: body?.format });
    if (result.stored) return Response.json({ exportId: result.exportId }, { headers: HEADERS });
    return new Response(Buffer.from(result.file), {
      headers: {
        ...HEADERS,
        "content-type": result.contentType,
        "content-length": String(result.file.byteLength),
        "content-disposition": contentDisposition(result.filename),
        "x-export-id": result.exportId,
      },
    });
  } catch (error) {
    if (error instanceof ExportError) {
      return Response.json({ error: error.message, ...(error.reason ? { reason: error.reason } : {}) }, { status: error.status, headers: HEADERS });
    }
    console.error(JSON.stringify({ event: "export.failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: EXPORT_COPY.errors.failed }, { status: 500, headers: HEADERS });
  }
}
