import "server-only";
import type { CitationStyleId } from "@/lib/ai/citations";
import { canExport, chargeAction } from "@/lib/billing/gate";
import type { ReasonCode } from "@/lib/billing/types";
import { EXPORT_COPY } from "@/lib/copy/export";
import { db } from "@/lib/db";
import { HIDDEN_TASKS, outputKindOf, type StoredReference } from "@/lib/generation/types";
import { blobConfigured, writeBlob } from "@/lib/uploads/blob";
import { addStorage } from "@/lib/uploads/storage";
import { printAssets } from "./assets";
import { resolveFormat } from "./format";
import { buildPrintHtml } from "./html";
import { BrowserUnavailableError, renderPdf, type RenderTimings } from "./pdf";
import { coverFor, exportFileName, loadReferencePapers } from "./queries";
import { buildPrintReferences, citationStyleOf, isCitationStyle } from "./references";

const E = EXPORT_COPY.errors;

/** Exports per user per minute (counted from Export rows, stored or streamed). */
export const EXPORT_RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;
/** Stored exports are deleted by the daily clean-up job after this long. */
export const EXPORT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Error with a user-safe message, an HTTP status and (for plan rules) a reason code. */
export class ExportError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: ReasonCode | null = null,
  ) {
    super(message);
    this.name = "ExportError";
  }
}

export type ExportResult =
  | { stored: true; exportId: string }
  /** No Blob store (or storing failed): the PDF goes back in the response and is not kept. */
  | { stored: false; exportId: string; pdf: Uint8Array; filename: string };

export function exportPath(userId: string, projectId: string, generationId: string, now: Date): string {
  return `exports/${userId}/${projectId}/${generationId}-${now.getTime()}.pdf`;
}

/**
 * Builds the PDF of a finished output and stores it privately for 7 days (or returns it directly when no
 * Blob store is configured). The reference style defaults to the project's. Checks: ownership, finished output, plan (Free: EXPORT_LOCKED; lapsed:
 * NEED_UPGRADE; unverified email: EMAIL_UNVERIFIED) and the per-minute rate limit.
 */
export async function createExport(
  userId: string,
  input: { projectId: string; outputId: string; style?: unknown },
  now = new Date(),
): Promise<ExportResult> {
  if (input.style !== undefined && input.style !== null && !isCitationStyle(input.style)) throw new ExportError(E.badRequest, 400);
  const output = await db.generation.findFirst({
    where: { id: input.outputId, projectId: input.projectId, userId, task: { notIn: HIDDEN_TASKS } },
    select: {
      id: true,
      task: true,
      status: true,
      content: true,
      question: true,
      instructions: true,
      references: true,
      project: { select: { topic: true, title: true, briefJson: true, briefConfirmedAt: true, citationStyle: true } },
    },
  });
  if (!output) throw new ExportError(E.notFound, 404);
  if ((output.status !== "complete" && output.status !== "flagged") || !output.content) throw new ExportError(E.notFinished, 409);

  const gate = await canExport(userId);
  if (!gate.ok) throw new ExportError(gate.message, 402, gate.reason);

  const recent = await db.export.count({ where: { userId, createdAt: { gt: new Date(now.getTime() - RATE_WINDOW_MS) } } });
  if (recent >= EXPORT_RATE_LIMIT) throw new ExportError(E.tooMany, 429);

  const kind = outputKindOf(output.task);
  const { cover, brief } = coverFor(output.project, kind, output.question, now);
  const format = resolveFormat(kind, brief?.document_format, output.instructions);
  const style: CitationStyleId = isCitationStyle(input.style) ? input.style : citationStyleOf(output.project.citationStyle);

  const stored = (output.references as { entries?: StoredReference[] } | null)?.entries ?? [];
  const started = performance.now();
  const [paperMap, assets] = await Promise.all([loadReferencePapers(stored), printAssets()]);
  const loadMs = Math.round(performance.now() - started);

  let pdf: Uint8Array;
  try {
    const htmlStarted = performance.now();
    const html = buildPrintHtml(
      { cover, kind, markdown: output.content, references: buildPrintReferences(stored, paperMap, style), style, format },
      { assetCss: assets.fontCss, sansCss: assets.sansCss, mathCss: assets.mathCss },
    );
    const htmlMs = Math.round(performance.now() - htmlStarted);
    const timings: Partial<RenderTimings> = {};
    pdf = await renderPdf(html, timings, format);
    console.info(
      JSON.stringify({
        event: "export.timing",
        loadMs,
        htmlMs,
        htmlKb: Math.round(html.length / 1024),
        ...timings,
        totalMs: Math.round(performance.now() - started),
      }),
    );
  } catch (error) {
    const unavailable = error instanceof BrowserUnavailableError;
    console.error(JSON.stringify({ event: "export.render_failed", unavailable, error: error instanceof Error ? error.name : "UnknownError" }));
    throw new ExportError(unavailable ? E.unavailable : E.failed, unavailable ? 503 : 500);
  }

  const expiresAt = new Date(now.getTime() + EXPORT_TTL_MS);
  const base = { userId, projectId: input.projectId, generationId: output.id, format: "pdf", citationStyle: style, bytes: pdf.byteLength, expiresAt };
  let result: ExportResult | null = null;

  if (blobConfigured()) {
    const blobPath = exportPath(userId, input.projectId, output.id, now);
    try {
      await writeBlob(blobPath, pdf, "application/pdf");
      const row = await db.$transaction(async (tx) => {
        const created = await tx.export.create({ data: { ...base, blobPath, status: "ready" }, select: { id: true } });
        await addStorage(tx, userId, pdf.byteLength);
        return created;
      });
      result = { stored: true, exportId: row.id };
    } catch (error) {
      console.error(JSON.stringify({ event: "export.store_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  if (!result) {
    const row = await db.export.create({ data: { ...base, blobPath: null, status: "streamed" }, select: { id: true } });
    result = { stored: false, exportId: row.id, pdf, filename: exportFileName(cover.title, cover.documentType) };
  }

  try {
    await chargeAction(userId, "export-pdf", { note: `export:${result.exportId}` });
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.charge_failed", action: "export-pdf", error: error instanceof Error ? error.name : "UnknownError" }));
  }
  return result;
}
