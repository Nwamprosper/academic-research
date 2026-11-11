import { getPlanConfig } from "@/lib/billing/config";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { db } from "@/lib/db";
import { contentDisposition } from "@/lib/export/download";
import { newWatermarkId } from "@/lib/export/trace";
import { buildDeckFile } from "@/lib/presentation/from-document";
import { loadSourceDoc } from "@/lib/presentation/load-source";
import { pptxFileName } from "@/lib/presentation/schema";
import { hydrateSlides, parseStoredDeck } from "@/lib/presentation/stored-deck";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const maxDuration = 300;

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

type Context = { params: Promise<{ id: string; outputId: string }> };

/**
 * Downloads a finished presentation as an editable .pptx (owner only, on plans that include presentations).
 * The pictures are read again from the uploaded file, so nothing is kept beyond the stored slide plan.
 */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401, headers: HEADERS });
  const { id: projectId, outputId } = await params;

  const generation = await db.generation.findFirst({
    where: { id: outputId, projectId, userId: user.id, task: "presentation", status: { in: ["complete", "flagged"] } },
    select: { content: true },
  });
  if (!generation) return Response.json({ error: "This presentation was not found." }, { status: 404, headers: HEADERS });

  const plan = await getPlanConfig(user.plan);
  if (!plan.documentKinds.includes("presentation")) {
    return Response.json({ error: PRESENTATION_COPY.downloadLocked, reason: "NEED_UPGRADE" }, { status: 402, headers: HEADERS });
  }

  const stored = parseStoredDeck(generation.content);
  if (!stored) return Response.json({ error: PRESENTATION_COPY.unreadable }, { status: 422, headers: HEADERS });

  try {
    // The original file may have been deleted since: the slides still download, without their pictures.
    const images = await loadSourceDoc(user.id, projectId, stored.fileId).then((r) => r.doc.images).catch(() => []);
    const { slides } = hydrateSlides(stored.slides, images);
    const buffer = await buildDeckFile(stored.title, slides);
    await db.export.create({
      data: {
        userId: user.id,
        projectId,
        generationId: outputId,
        format: "pptx",
        citationStyle: "apa",
        blobPath: null,
        bytes: buffer.byteLength,
        status: "streamed",
        watermarkId: newWatermarkId(),
        expiresAt: new Date(),
      },
    });
    return new Response(new Uint8Array(buffer), {
      headers: {
        ...HEADERS,
        "content-type": PPTX_TYPE,
        "content-length": String(buffer.byteLength),
        "content-disposition": contentDisposition(pptxFileName(stored.title)),
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "slides_pptx.failed", error: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message : String(error) }));
    return Response.json({ error: PRESENTATION_COPY.invalidOutput }, { status: 500, headers: HEADERS });
  }
}
