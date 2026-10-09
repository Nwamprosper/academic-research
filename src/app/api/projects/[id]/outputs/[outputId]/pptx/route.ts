import { getPlanConfig } from "@/lib/billing/config";
import { EXPORT_COPY } from "@/lib/copy/export";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { db } from "@/lib/db";
import { contentDisposition } from "@/lib/export/download";
import { ensurePublicCode, newWatermarkId, traceText } from "@/lib/export/trace";
import { deckFigures } from "@/lib/figures/service";
import { buildPptx } from "@/lib/presentation/pptx";
import { parseDeck, pptxFileName } from "@/lib/presentation/schema";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const maxDuration = 60;

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

type Context = { params: Promise<{ id: string; outputId: string }> };

/** Downloads a finished presentation as a PowerPoint file (owner only, on plans that include presentations). */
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

  const deck = parseDeck(generation.content);
  if (!deck) return Response.json({ error: PRESENTATION_COPY.unreadable }, { status: 422, headers: HEADERS });

  try {
    const watermarkId = newWatermarkId();
    const trace = traceText(await ensurePublicCode(user.id), watermarkId);
    const figures = await deckFigures(user.id, projectId);
    const buffer = await buildPptx(deck, { author: user.name ?? undefined, trace, ...(plan.exportWatermark ? { watermark: EXPORT_COPY.watermark } : {}) }, figures);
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
        watermarkId,
        expiresAt: new Date(),
      },
    });
    return new Response(new Uint8Array(buffer), {
      headers: {
        ...HEADERS,
        "content-type": PPTX_TYPE,
        "content-length": String(buffer.byteLength),
        "content-disposition": contentDisposition(pptxFileName(deck.title)),
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "pptx.failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: PRESENTATION_COPY.invalidOutput }, { status: 500, headers: HEADERS });
  }
}
