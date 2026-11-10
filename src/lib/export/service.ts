import { recordSuccess } from "@/lib/feedback/rating";
import "server-only";
import type { CitationStyleId } from "@/lib/ai/citations";
import { getPlanConfig } from "@/lib/billing/config";
import { canExport, chargeAction } from "@/lib/billing/gate";
import type { ReasonCode } from "@/lib/billing/types";
import { EXPORT_COPY } from "@/lib/copy/export";
import { db } from "@/lib/db";
import { fullDocumentPrint, frozenLayout } from "@/lib/full-document/print";
import { outlineUnits } from "@/lib/corrections/outline";
import { buildPageMap } from "@/lib/corrections/page-map";
import { printFigures } from "@/lib/figures/service";
import { frontPagesFor } from "@/lib/it-report/front-pages";
import { FULL_DOCUMENT_TASK, HIDDEN_TASKS, outputKindOf, type StoredReference } from "@/lib/generation/types";
import { extractPdfPages } from "@/lib/rag/extract";
import type { LayoutKind } from "@/lib/templates/layout";
import { blobConfigured, writeBlob } from "@/lib/uploads/blob";
import { addStorage } from "@/lib/uploads/storage";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { printAssets } from "./assets";
import { buildDocx } from "./docx";
import { EXPORT_MIME, isDocumentFormat, type DocumentFormat } from "./formats";
import { appearanceOrder, buildPrintDocument, type PrintInput } from "./html";
import { BrowserUnavailableError, renderPdf, type RenderTimings } from "./pdf";
import { coverFor, exportFileName, loadReferencePapers } from "./queries";
import { relabelReferences } from "@/lib/citations/relabel";
import { UNIZIK_SPEC } from "@/lib/citations/render";
import { buildPrintReferences, citationStyleFor, isCitationStyle } from "./references";
import { ensurePublicCode, newWatermarkId, traceText } from "./trace";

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
  /** No Blob store (or storing failed): the file goes back in the response and is not kept. */
  | { stored: false; exportId: string; file: Uint8Array; contentType: string; filename: string };

async function planOf(userId: string) {
  const account = await db.user.findUnique({ where: { id: userId }, select: { plan: true } });
  return getPlanConfig(account?.plan ?? "free");
}

export function exportPath(userId: string, projectId: string, generationId: string, now: Date, format: DocumentFormat = "pdf"): string {
  return `exports/${userId}/${projectId}/${generationId}-${now.getTime()}.${format}`;
}

/**
 * Builds the PDF (or, on Student and Pro, the Word file) of a finished output and stores it privately for
 * 7 days (or returns it directly when no Blob store is configured). The reference style defaults to the
 * project's. Checks: ownership, finished output, plan (format not in the plan: NEED_UPGRADE; lapsed:
 * NEED_UPGRADE; unverified email: EMAIL_UNVERIFIED) and the per-minute rate limit. Free PDFs carry the
 * light Free version watermark; every file carries a small reference (public code and watermark id).
 */
export async function createExport(
  userId: string,
  input: { projectId: string; outputId: string; style?: unknown; format?: unknown },
  now = new Date(),
): Promise<ExportResult> {
  if (input.style !== undefined && input.style !== null && !isCitationStyle(input.style)) throw new ExportError(E.badRequest, 400);
  if (input.format !== undefined && input.format !== null && !isDocumentFormat(input.format)) throw new ExportError(E.badFormat, 400);
  const format: DocumentFormat = isDocumentFormat(input.format) ? input.format : "pdf";
  const output = await db.generation.findFirst({
    where: { id: input.outputId, projectId: input.projectId, userId, OR: [{ task: { notIn: HIDDEN_TASKS } }, { task: FULL_DOCUMENT_TASK }] },
    select: {
      id: true,
      task: true,
      status: true,
      content: true,
      question: true,
      instructions: true,
      references: true,
      project: {
        select: { id: true, topic: true, title: true, briefJson: true, briefConfirmedAt: true, citationStyle: true, schoolFormat: true, projectType: true, formatCache: true },
      },
    },
  });
  if (!output) throw new ExportError(E.notFound, 404);
  if ((output.status !== "complete" && output.status !== "flagged") || !output.content) throw new ExportError(E.notFinished, 409);

  const gate = await canExport(userId, format === "docx" ? "export-docx" : "export-pdf");
  if (!gate.ok) throw new ExportError(gate.message, 402, gate.reason);

  const [plan, publicCode] = await Promise.all([planOf(userId), ensurePublicCode(userId)]);
  const watermarkId = newWatermarkId();

  const recent = await db.export.count({ where: { userId, createdAt: { gt: new Date(now.getTime() - RATE_WINDOW_MS) } } });
  if (recent >= EXPORT_RATE_LIMIT) throw new ExportError(E.tooMany, 429);

  const full = output.task === FULL_DOCUMENT_TASK ? await fullDocumentPrint(output.id, output.project, now) : null;
  if (output.task === FULL_DOCUMENT_TASK && !full) throw new ExportError(E.notFound, 404);
  const kind: LayoutKind = full ? "full-document" : outputKindOf(output.task);
  const { cover, brief } = full ?? coverFor(output.project, outputKindOf(output.task), output.question, now);
  const style: CitationStyleId = isCitationStyle(input.style) ? input.style : citationStyleFor(output.project);

  const storedRaw = (output.references as { entries?: StoredReference[] } | null)?.entries ?? [];
  const started = performance.now();
  const [paperMap, assets, resolved, figures] = await Promise.all([
    loadReferencePapers(storedRaw),
    format === "pdf" ? printAssets() : null,
    resolveProjectLayout({
      kind,
      project: output.project,
      documentFormat: brief?.document_format,
      country: brief?.country,
      instructions: output.instructions,
      citationStyle: style,
      read: !full,
    }),
    printFigures(userId, input.projectId, output.content),
  ]);
  // The Unizik style labels every cited source once for the whole document (also for outputs written before it, or I.T. reports).
  const stored =
    style === "unizik"
      ? relabelReferences(storedRaw, new Map([...paperMap].map(([id, p]) => [id, { ...p, id }])), UNIZIK_SPEC)
      : storedRaw;
  const layout = full ? frozenLayout(resolved.layout, full.template) : resolved.layout;
  const loadMs = Math.round(performance.now() - started);

  const printInput: PrintInput = {
    cover,
    kind,
    markdown: output.content,
    references: buildPrintReferences(stored, paperMap, style, appearanceOrder(output.content)),
    style,
    layout,
    ...(full ? { frontContent: full.frontContent, appendices: full.appendices } : {}),
    // An industrial-training report prints the student's dedication and acknowledgements (or the editable draft).
    ...(kind === "it-report" && brief
      ? (() => {
          const pages = frontPagesFor(brief);
          return { frontContent: { dedication: pages.dedication, acknowledgement: pages.acknowledgement } };
        })()
      : {}),
    trace: traceText(publicCode, watermarkId),
    figures,
  };

  let file: Uint8Array;
  let frontPages = 0;
  try {
    if (format === "docx") {
      file = await buildDocx(printInput);
      console.info(JSON.stringify({ event: "export.timing", format, loadMs, totalMs: Math.round(performance.now() - started) }));
    } else {
      const printed = await printPdf(printInput, assets!, plan.exportWatermark, loadMs, started);
      file = printed.pdf;
      frontPages = printed.frontPages;
    }
  } catch (error) {
    const unavailable = error instanceof BrowserUnavailableError;
    console.error(JSON.stringify({ event: "export.render_failed", format, unavailable, error: error instanceof Error ? error.name : "UnknownError" }));
    throw new ExportError(unavailable ? E.unavailable : E.failed, unavailable ? 503 : 500);
  }

  if (format === "pdf") await savePageMap({ id: output.id, content: output.content, references: output.references }, file, frontPages);

  const expiresAt = new Date(now.getTime() + EXPORT_TTL_MS);
  const base = { userId, projectId: input.projectId, generationId: output.id, format, citationStyle: style, bytes: file.byteLength, expiresAt, watermarkId };
  let result: ExportResult | null = null;

  if (blobConfigured()) {
    const blobPath = exportPath(userId, input.projectId, output.id, now, format);
    try {
      await writeBlob(blobPath, file, EXPORT_MIME[format]);
      const row = await db.$transaction(async (tx) => {
        const created = await tx.export.create({ data: { ...base, blobPath, status: "ready" }, select: { id: true } });
        await addStorage(tx, userId, file.byteLength);
        return created;
      });
      result = { stored: true, exportId: row.id };
    } catch (error) {
      console.error(JSON.stringify({ event: "export.store_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
  if (!result) {
    const row = await db.export.create({ data: { ...base, blobPath: null, status: "streamed" }, select: { id: true } });
    result = { stored: false, exportId: row.id, file, contentType: EXPORT_MIME[format], filename: exportFileName(cover.title, cover.documentType, format) };
  }

  const action = format === "docx" ? "export-docx" : "export-pdf";
  try {
    await chargeAction(userId, action, { note: `export:${result.exportId}` });
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.charge_failed", action, error: error instanceof Error ? error.name : "UnknownError" }));
  }
  await recordSuccess(userId);
  return result;
}

/**
 * Records which sections fall on which printed body page, so corrections can be located by page number.
 * Never fails the export.
 */
async function savePageMap(output: { id: string; content: string; references: unknown }, file: Uint8Array, frontPages: number): Promise<void> {
  try {
    const { pages } = await extractPdfPages(new Uint8Array(file));
    const ownChapters = (output.references as { ownChapters?: string[] } | null)?.ownChapters;
    const map = buildPageMap(pages.map((p) => p.text), frontPages, outlineUnits(output.content, { ownChapters }), output.content);
    await db.generation.update({ where: { id: output.id }, data: { pageMap: map as object } });
  } catch (error) {
    console.error(JSON.stringify({ event: "export.page_map_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }
}

async function printPdf(
  input: PrintInput,
  assets: Awaited<ReturnType<typeof printAssets>>,
  watermark: boolean,
  loadMs: number,
  started: number,
): Promise<{ pdf: Uint8Array; frontPages: number }> {
  const htmlStarted = performance.now();
  const doc = buildPrintDocument(input, { assetCss: assets.fontCss, sansCss: assets.sansCss, mathCss: assets.mathCss });
  const html = doc.html;
  const htmlMs = Math.round(performance.now() - htmlStarted);
  const timings: Partial<RenderTimings> = {};
  const paginate = { ...doc.print.paginate, trace: input.trace ?? null, ...(watermark ? { watermark: EXPORT_COPY.watermark } : {}) };
  const print = { ...doc.print, paginate };
  const pdf = await renderPdf(html, timings, print);
  console.info(
    JSON.stringify({
      event: "export.timing",
      format: "pdf",
      loadMs,
      htmlMs,
      htmlKb: Math.round(html.length / 1024),
      ...timings,
      totalMs: Math.round(performance.now() - started),
    }),
  );
  return { pdf, frontPages: timings.frontPages ?? 0 };
}
