import "server-only";
import { generate } from "@/lib/ai/generate";
import { API_KEY_ENV, resolveRoute, TASK_ROUTES } from "@/lib/ai/models";
import { TASK_PROMPTS } from "@/lib/ai/prompts/tasks";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import { FIGURES_COPY } from "@/lib/copy/figures";
import { db } from "@/lib/db";
import type { PrintFigure } from "@/lib/export/html";
import { blobInfo, deleteBlobs, readBlob, writeBlob } from "@/lib/uploads/blob";
import { prepareImageForReading } from "@/lib/uploads/image-resize";
import { addStorage, releaseStorage } from "@/lib/uploads/storage";
import type { PptxFigure } from "@/lib/presentation/pptx";
import { captionLine, placedFigureIds, type FigureView } from "./markdown";
import { prepareFigure } from "./image";
import { insertOrganogramToken } from "./organogram";
import type { PromptFigure } from "./prompt";
import {
  FIGURE_WARNINGS,
  MAX_CAPTION,
  MAX_CREDIT,
  MAX_FIGURES,
  MAX_PLACEMENT,
  parseCaptionReply,
  usableFigure,
  type CaptionReading,
  type FigureItem,
  type FigureStatus,
  type FigureWarning,
} from "./types";

export const FIGURE_CAPTION_TASK = "figure-caption" as const;
export type FigureKind = "photo" | "organogram";
const E = FIGURES_COPY.errors;

export class FigureError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Called while preparing a figure upload: a new figure (within the limit) or a replacement for one. */
export async function claimFigureSlot(userId: string, projectId: string, fileId: string, replaceId?: string | null, kind: FigureKind = "photo"): Promise<void> {
  if (kind === "organogram") {
    // One organisational chart per project: a new upload replaces the current one.
    const current = await db.figure.findFirst({ where: { projectId, userId, kind: "organogram" }, select: { id: true } });
    if (current) await db.figure.update({ where: { id: current.id }, data: { pendingFileId: fileId } });
    else await db.figure.create({ data: { userId, projectId, fileId, kind: "organogram", chapter: 2, captionConfirmed: true, rightsConfirmed: true } });
    return;
  }
  if (replaceId) {
    const figure = await db.figure.findFirst({ where: { id: replaceId, userId, projectId }, select: { id: true, pendingFileId: true } });
    if (!figure) throw new FigureError(E.notFound, 404);
    await db.figure.update({ where: { id: figure.id }, data: { pendingFileId: fileId } });
    return;
  }
  const count = await db.figure.count({ where: { projectId, userId, kind: "photo" } });
  if (count >= MAX_FIGURES) throw new FigureError(E.tooMany(MAX_FIGURES));
  await db.figure.create({ data: { userId, projectId, fileId, order: count } });
}

/** Asks for a caption suggestion and the people, confidential and text checks; null when unavailable. */
async function readFigure(userId: string, data: Uint8Array): Promise<CaptionReading | null> {
  if (!process.env[API_KEY_ENV[resolveRoute(FIGURE_CAPTION_TASK).provider]]?.trim()) return null;
  try {
    const prepared = await prepareImageForReading(data);
    const result = await generate({
      task: FIGURE_CAPTION_TASK,
      system: TASK_PROMPTS[FIGURE_CAPTION_TASK],
      messages: [{ role: "user", content: "Suggest a caption for the attached figure, following the rules." }],
      images: [{ mediaType: prepared.mediaType, data: Buffer.from(prepared.bytes).toString("base64") }],
    });
    await db.usageEvent
      .create({
        data: {
          userId,
          task: FIGURE_CAPTION_TASK,
          provider: result.provider,
          model: result.model,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          cacheReadTokens: result.usage.cacheReadTokens,
          costUsd: roundUsd(estimateCostUsd(TASK_ROUTES[FIGURE_CAPTION_TASK].tier, result.usage)).toFixed(6),
        },
      })
      .catch(() => {});
    return parseCaptionReply(result.text);
  } catch (error) {
    console.warn(JSON.stringify({ event: "figures.caption_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return null;
  }
}

type FigureFile = { id: string; userId: string; projectId: string; blobPath: string; bytes: number; blobUrl: string };

/**
 * Background processing for a figure upload (instead of text extraction): the image is re-encoded without
 * metadata and stored in place of the original, a caption is suggested, quality and content warnings are
 * recorded, and a replacement takes the old image's place. Free: no coins are charged.
 */
export async function processFigureFile(file: FigureFile, original: Uint8Array): Promise<void> {
  const prepared = await prepareFigure(original);
  const ext = prepared.mediaType === "image/png" ? "png" : "jpg";
  const path = `${file.blobPath.replace(/\.[a-z0-9]+$/i, "")}-figure.${ext}`;
  await writeBlob(path, prepared.data, prepared.mediaType);
  const info = await blobInfo(path);
  const newBytes = info?.size ?? prepared.data.byteLength;
  await db.$transaction(async (tx) => {
    await tx.projectFile.update({ where: { id: file.id }, data: { blobPath: path, blobUrl: info?.url ?? file.blobUrl, bytes: newBytes, mime: prepared.mediaType } });
    if (newBytes < file.bytes) await releaseStorage(tx, file.userId, file.bytes - newBytes);
    else await addStorage(tx, file.userId, newBytes - file.bytes);
  });
  if (path !== file.blobPath) await deleteBlobs([file.blobPath], { fileId: file.id });

  const figure = await db.figure.findFirst({ where: { OR: [{ fileId: file.id }, { pendingFileId: file.id }] }, select: { id: true, fileId: true, pendingFileId: true, kind: true } });
  if (!figure) return;
  // An organisational chart needs no caption suggestion or content checks (no AI call).
  const reading = figure.kind === "organogram" ? null : await readFigure(file.userId, prepared.data);
  const warnings: FigureWarning[] = figure.kind === "organogram" ? [] : [...prepared.warnings];
  if (reading?.people) warnings.push("people");
  if (reading?.confidential) warnings.push("confidential");
  if (reading?.text) warnings.push("text");
  const image = { width: prepared.width, height: prepared.height, warnings, suggestedCaption: reading?.caption ?? null };

  if (figure.pendingFileId === file.id) {
    // A replacement: the figure keeps its id, caption and place in the text; only the image changes.
    await db.figure.update({ where: { id: figure.id }, data: { ...image, fileId: file.id, pendingFileId: null } });
    if (figure.fileId && figure.fileId !== file.id) await deleteFigureFile(file.userId, figure.fileId);
    return;
  }
  await db.figure.update({ where: { id: figure.id }, data: image });
}

async function deleteFigureFile(userId: string, fileId: string) {
  const { deleteProjectFile } = await import("@/lib/uploads/service");
  await deleteProjectFile(userId, fileId).catch((error) => console.warn("Deleting figure image failed:", error));
}

function statusOf(file: { status: string } | undefined): FigureStatus {
  if (!file) return "missing";
  if (file.status === "ready") return "ready";
  if (file.status === "failed") return "failed";
  return "processing";
}

const isWarning = (w: string): w is FigureWarning => (FIGURE_WARNINGS as readonly string[]).includes(w);

/** The project's figures for its owner, in order, with the state of their images. */
export async function listFigures(userId: string, projectId: string, kind: FigureKind | "all" = "photo"): Promise<FigureItem[]> {
  const figures = await db.figure.findMany({ where: { userId, projectId, ...(kind === "all" ? {} : { kind }) }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  const fileIds = figures.flatMap((f) => [f.fileId, f.pendingFileId]).filter((id): id is string => Boolean(id));
  const files = fileIds.length
    ? await db.projectFile.findMany({ where: { id: { in: fileIds }, userId }, select: { id: true, status: true, error: true } })
    : [];
  const byId = new Map(files.map((f) => [f.id, f]));
  return figures.map((f) => {
    const file = f.fileId ? byId.get(f.fileId) : undefined;
    const pending = f.pendingFileId ? byId.get(f.pendingFileId) : undefined;
    const status = statusOf(file);
    return {
      id: f.id,
      status,
      error: status === "failed" ? (file?.error ?? E.processingFailed) : pending?.status === "failed" ? (pending.error ?? E.processingFailed) : null,
      caption: f.caption,
      suggestedCaption: f.suggestedCaption,
      captionConfirmed: f.captionConfirmed,
      credit: f.credit,
      rightsConfirmed: f.rightsConfirmed,
      chapter: f.chapter,
      placement: f.placement,
      warnings: f.warnings.filter(isWarning),
      width: f.width,
      height: f.height,
      replacing: Boolean(pending && pending.status !== "failed"),
      src: status === "ready" ? `/api/figures/${f.id}/image?v=${f.fileId}` : null,
    };
  });
}

export type FigureUpdate = {
  caption?: string;
  confirmCaption?: boolean;
  credit?: string | null;
  rightsConfirmed?: boolean;
  chapter?: number | null;
  placement?: string | null;
};

/** Saves the student's details. A caption counts as confirmed only when the student saves it. */
export async function updateFigure(userId: string, figureId: string, input: FigureUpdate): Promise<void> {
  const figure = await db.figure.findFirst({ where: { id: figureId, userId }, select: { id: true } });
  if (!figure) throw new FigureError(E.notFound, 404);
  const caption = input.caption?.replace(/\s+/g, " ").trim().slice(0, MAX_CAPTION);
  if (input.confirmCaption && !caption) throw new FigureError(E.captionRequired);
  const chapter = input.chapter == null ? input.chapter : Number.isInteger(input.chapter) && input.chapter >= 1 && input.chapter <= 20 ? input.chapter : undefined;
  await db.figure.update({
    where: { id: figure.id },
    data: {
      ...(caption !== undefined ? { caption, captionConfirmed: Boolean(input.confirmCaption && caption) } : {}),
      ...(input.credit !== undefined ? { credit: input.credit?.replace(/\s+/g, " ").trim().slice(0, MAX_CREDIT) || null } : {}),
      ...(input.rightsConfirmed !== undefined ? { rightsConfirmed: input.rightsConfirmed } : {}),
      ...(chapter !== undefined ? { chapter } : {}),
      ...(input.placement !== undefined ? { placement: input.placement?.replace(/\s+/g, " ").trim().slice(0, MAX_PLACEMENT) || null } : {}),
    },
  });
}

/**
 * The industrial-training wizard's "I may use these photos" step: every ready photo is confirmed in one go,
 * takes its suggested caption when the student wrote none (or a plain neutral one), and goes to Chapter Three
 * unless the student chose another chapter. Captions stay editable afterwards. Returns the photos confirmed.
 */
export async function acceptFigures(userId: string, projectId: string): Promise<number> {
  const figures = await listFigures(userId, projectId);
  let accepted = 0;
  for (const f of figures) {
    if (f.status !== "ready") continue;
    const caption = f.caption.trim() || f.suggestedCaption?.trim() || E.neutralCaption;
    await db.figure.update({
      where: { id: f.id },
      data: {
        caption: caption.slice(0, MAX_CAPTION),
        captionConfirmed: true,
        rightsConfirmed: true,
        ...(f.chapter == null ? { chapter: 3 } : {}),
      },
    });
    accepted++;
  }
  return accepted;
}

/** Removes a figure and its images. Text that placed it shows nothing there from now on. */
export async function deleteFigure(userId: string, figureId: string): Promise<string> {
  const figure = await db.figure.findFirst({ where: { id: figureId, userId }, select: { id: true, projectId: true, fileId: true, pendingFileId: true } });
  if (!figure) throw new FigureError(E.notFound, 404);
  await db.figure.delete({ where: { id: figure.id } });
  for (const fileId of [figure.fileId, figure.pendingFileId]) if (fileId) await deleteFigureFile(userId, fileId);
  return figure.projectId;
}

/** The owner's current figure image, for the private image route. */
export async function figureImage(userId: string, figureId: string) {
  const figure = await db.figure.findFirst({ where: { id: figureId, userId }, select: { fileId: true } });
  if (!figure?.fileId) return null;
  const file = await db.projectFile.findFirst({ where: { id: figure.fileId, userId, status: "ready", role: "figure" }, select: { blobPath: true, mime: true, bytes: true } });
  return file;
}

/** Figures the writer may place: an image, a confirmed caption and confirmed rights. */
export async function figuresForWriting(userId: string, projectId: string) {
  return (await listFigures(userId, projectId)).filter(usableFigure);
}

export function promptFigure(f: FigureItem): PromptFigure {
  return { id: f.id, caption: f.caption, chapter: f.chapter, placement: f.placement };
}

/** Every figure of the project as the renderer needs it (deleted images show a placeholder). */
export async function figureViews(userId: string, projectId: string): Promise<(FigureView & { src: string | null })[]> {
  const [figures, organogram] = await Promise.all([listFigures(userId, projectId, "all"), organogramState(userId, projectId)]);
  return figures.map((f) => ({ id: f.id, caption: f.id === organogram?.id ? organogram.caption : f.caption, credit: f.credit, hasImage: f.status === "ready", src: f.src }));
}

/** The caption printed under the company's organisational chart. */
export function organogramCaption(company: string): string {
  return `Organizational Structure of ${company.trim() || "[Company name]"}`;
}

/** The project's organisational chart (if any) with the caption built from the current company name. */
export async function organogramState(userId: string, projectId: string): Promise<{ id: string; caption: string } | null> {
  const figure = await db.figure.findFirst({ where: { userId, projectId, kind: "organogram" }, select: { id: true } });
  if (!figure) return null;
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { briefJson: true } });
  const company = (project?.briefJson as { training_organization?: unknown } | null)?.training_organization;
  return { id: figure.id, caption: organogramCaption(typeof company === "string" ? company : "") };
}

/**
 * Places the organisational chart in the company profile chapter (Chapter Two): at the end of its
 * "Organisational Structure" subsection when there is one, else at the end of the chapter. Nothing changes
 * without an uploaded chart or when the chart is already placed. Deterministic: no AI is involved.
 */
export async function placeOrganogram(markdown: string, userId: string, projectId: string): Promise<string> {
  const organogram = await organogramState(userId, projectId);
  if (!organogram || markdown.includes(`[[figure:${organogram.id}]]`)) return markdown;
  const ready = (await listFigures(userId, projectId, "organogram"))[0];
  if (!ready || ready.status !== "ready") return markdown;
  return insertOrganogramToken(markdown, organogram.id);
}


/** The project's usable figures as presentation slides, numbered in order ("Figure 1: …"). */
export async function deckFigures(userId: string, projectId: string): Promise<PptxFigure[]> {
  const usable = await figuresForWriting(userId, projectId);
  if (!usable.length) return [];
  const printed = await printFiguresById(userId, projectId, usable.map((f) => f.id));
  const byId = new Map(printed.map((p) => [p.id, p]));
  const shown = usable.flatMap((f) => {
    const printedFigure = byId.get(f.id);
    const image = printedFigure?.image;
    return image && image.mediaType !== "image/svg+xml" ? [{ view: printedFigure, image: { ...image, mediaType: image.mediaType } }] : [];
  });
  return shown.map(({ view, image }, i) => ({ caption: captionLine(`Figure ${i + 1}`, view, ":"), ...image }));
}

/** Figures placed in a document, with their image bytes, for PDF and Word exports. */
export async function printFigures(userId: string, projectId: string, markdown: string): Promise<PrintFigure[]> {
  const placed = placedFigureIds(markdown);
  if (!placed.length) return [];
  const { chartIdsIn, printCharts } = await import("@/lib/analysis/service");
  const charts = new Set(chartIdsIn(markdown));
  const uploaded = placed.filter((id) => !charts.has(id));
  const [figures, chartFigures] = await Promise.all([uploaded.length ? printFiguresById(userId, projectId, uploaded) : [], charts.size ? printCharts(userId, markdown) : []]);
  return [...figures, ...chartFigures];
}

async function printFiguresById(userId: string, projectId: string, ids: string[]): Promise<PrintFigure[]> {
  const figures = await db.figure.findMany({ where: { id: { in: ids }, userId, projectId } });
  const organogram = figures.some((f) => f.kind === "organogram") ? await organogramState(userId, projectId) : null;
  const files = await db.projectFile.findMany({
    where: { id: { in: figures.map((f) => f.fileId).filter((id): id is string => Boolean(id)) }, userId, status: "ready", role: "figure" },
    select: { id: true, blobPath: true, mime: true, bytes: true },
  });
  const byId = new Map(files.map((f) => [f.id, f]));
  return Promise.all(
    figures.map(async (f): Promise<PrintFigure> => {
      const file = f.fileId ? byId.get(f.fileId) : undefined;
      const data = file ? await readBlob(file.blobPath, file.bytes + 1).catch(() => null) : null;
      const image =
        data && f.width && f.height && (file!.mime === "image/png" || file!.mime === "image/jpeg")
          ? { data, mediaType: file!.mime as "image/png" | "image/jpeg", width: f.width, height: f.height }
          : null;
      return { id: f.id, caption: f.id === organogram?.id ? organogram.caption : f.caption, credit: f.credit, hasImage: Boolean(image), image };
    }),
  );
}
