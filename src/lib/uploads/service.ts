import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AIConfigError, AIProviderError } from "@/lib/ai/errors";
import { TASK_ROUTES } from "@/lib/ai/models";
import { getPlanConfig } from "@/lib/billing/config";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import { canPerform, chargeAction } from "@/lib/billing/gate";
import { checkUploadAllowed, kindsInGroup, monthStart, type PlanLimits } from "@/lib/billing/logic";
import type { ReasonCode } from "@/lib/billing/types";
import { FIGURES_COPY } from "@/lib/copy/figures";
import { UPLOADS_COPY, uploadReasonMessage } from "@/lib/copy/uploads";
import { db } from "@/lib/db";
import { deleteDatasetBlobs } from "@/lib/analysis/service";
import { claimFigureSlot, FigureError, processFigureFile } from "@/lib/figures/service";
import { isFileRole, type FileRole } from "@/lib/templates/format-guide";
import { analyseFormatGuide } from "@/lib/templates/format-guide-ai";
import { Prisma } from "@/generated/prisma/client";
import { parseCiteMeta } from "./cite-meta";
import { blobConfigured, blobInfo, deleteBlobs, readBlob, storageMode, writeTextBlob } from "./blob";
import { INLINE_TEXT_LIMIT, joinPages, previewOf } from "./derived";
import { ExtractionError, extractDocx, extractPdf, extractPlainText, extractPptx, extractXlsx, pdfPageCount, readPdfInfo, type ExtractedFile } from "./extract";
import { IMAGE_TASK, imageReadingAvailable, readImage } from "./image";
import { indexProjectFile } from "./index-file";
import {
  ACTION_FOR_KIND,
  canonicalMime,
  derivedPath,
  displayName,
  isUploadKind,
  isLegacyWord,
  kindFromName,
  sanitiseName,
  uploadPath,
  type FileItem,
  type FileStatus,
  type StorageSummary,
  type UploadKind,
} from "./kinds";
import { matchesKind } from "./magic";
import { releaseStorage } from "./storage";

const E = UPLOADS_COPY.errors;

/** Upload preparations (token requests) per user per minute. */
export const UPLOAD_RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;
/** A pending row older than this no longer holds a monthly slot or storage. */
const PENDING_HOLD_MS = 60 * 60_000;
/** Pending rows older than this are failed (the browser never finished the upload). */
const PENDING_EXPIRE_MS = 2 * 60 * 60_000;
/** Uploaded/processing rows older than this are failed as interrupted (retryable). */
const PROCESSING_EXPIRE_MS = 15 * 60_000;
/** Client upload tokens are valid for this long. */
const TOKEN_TTL_MS = 30 * 60_000;

/** Error with a user-safe message, an HTTP status and (for plan rules) a reason code. */
export class UploadError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: ReasonCode | null = null,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

function maxBytesFor(plan: PlanLimits, kind: UploadKind): number {
  return kind === "image" ? plan.maxImageBytes : plan.maxFileBytes;
}

function rejectReason(reason: ReasonCode): UploadError {
  return new UploadError(uploadReasonMessage(reason, E.invalidRequest), reason === "NEED_UPGRADE" ? 403 : 400, reason);
}

const ACTIVE_STATUSES: FileStatus[] = ["uploaded", "processing", "ready"];

/** Rows that count toward the monthly allowance and storage: verified files, plus recent pending ones. */
function countedWhere(userId: string, now: Date): Prisma.ProjectFileWhereInput {
  return {
    userId,
    OR: [{ status: { in: ACTIVE_STATUSES } }, { status: "pending", createdAt: { gt: new Date(now.getTime() - PENDING_HOLD_MS) } }],
  };
}

async function uploadContext(userId: string, kind: UploadKind, now: Date, excludeId?: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { plan: true, planStatus: true, emailVerified: true, storageBytesUsed: true },
  });
  const plan = await getPlanConfig(user.plan);
  const notThis = excludeId ? { id: { not: excludeId } } : {};
  const [monthlyCount, pending] = await Promise.all([
    db.projectFile.count({
      where: { ...countedWhere(userId, now), ...notThis, kind: { in: kindsInGroup(plan, kind) }, createdAt: { gte: monthStart(now) } },
    }),
    db.projectFile.aggregate({
      where: { userId, ...notThis, status: "pending", createdAt: { gt: new Date(now.getTime() - PENDING_HOLD_MS) } },
      _sum: { bytes: true },
    }),
  ]);
  const storageBytesUsed = Number(user.storageBytesUsed) + (pending._sum.bytes ?? 0);
  return { user: { emailVerified: Boolean(user.emailVerified), planStatus: user.planStatus }, plan, monthlyCount, storageBytesUsed };
}

const prepareSchema = z.object({
  type: z.literal("prepare"),
  projectId: z.string().min(1).max(64),
  name: z.string().min(1).max(500),
  size: z.number().int().positive(),
  contentType: z.string().max(200).default(""),
  /** "figure": an image placed in the documents (not a source). */
  role: z.literal("figure").optional(),
  /** With role "figure": the figure whose image this upload replaces. */
  figureId: z.string().min(1).max(40).optional(),
  /** With role "figure": the company's organisational chart (JPG or PNG only; one per project). */
  figureKind: z.literal("organogram").optional(),
});

/** `blob`: the browser uploads to Vercel Blob with a client token; `local`: it sends the bytes to `/api/uploads/[fileId]/local`. */
export type PreparedUpload = { fileId: string; pathname: string; contentType: string; multipart: boolean; mode: "blob" | "local" };

export function isPrepareBody(body: unknown): boolean {
  return Boolean(body && typeof body === "object" && (body as { type?: unknown }).type === "prepare");
}

/**
 * Step 1 of an upload: every check (ownership, rate limit, type, size, monthly count, storage, email,
 * plan) and a pending row whose path the client token will be bound to.
 */
export async function prepareUpload(userId: string, body: unknown, now = new Date()): Promise<PreparedUpload> {
  const mode = storageMode();
  if (mode === "none") throw new UploadError(E.notSetUp, 503);
  const parsed = prepareSchema.safeParse(body);
  if (!parsed.success) throw new UploadError(E.invalidRequest, 400);
  const input = parsed.data;

  const project = await db.project.findFirst({ where: { id: input.projectId, userId }, select: { id: true } });
  if (!project) throw new UploadError(E.projectNotFound, 404);

  const recent = await db.projectFile.count({ where: { userId, createdAt: { gt: new Date(now.getTime() - RATE_WINDOW_MS) } } });
  if (recent >= UPLOAD_RATE_LIMIT) throw new UploadError(E.tooMany, 429);

  if (isLegacyWord(input.name)) throw new UploadError(UPLOADS_COPY.legacyWord, 400, "TYPE_NOT_ALLOWED");
  const kind = kindFromName(input.name, input.contentType);
  const ctx = await uploadContext(userId, kind ?? "pdf", now);
  if (!kind) {
    if (!ctx.plan.uploadKinds.length) throw rejectReason("NEED_UPGRADE");
    throw rejectReason("TYPE_NOT_ALLOWED");
  }
  const reason = checkUploadAllowed(ctx.plan, ctx.user, {
    kind,
    bytes: input.size,
    storageBytesUsed: ctx.storageBytesUsed,
    monthlyCount: ctx.monthlyCount,
  });
  if (reason) throw rejectReason(reason);
  const figure = input.role === "figure";
  if (figure && kind !== "image") throw new UploadError(FIGURES_COPY.errors.notImage, 400);
  const organogram = figure && input.figureKind === "organogram";
  if (organogram && !(/\.(png|jpe?g)$/i.test(input.name) && /^image\/(png|jpe?g)$/i.test(input.contentType || (/\.png$/i.test(input.name) ? "image/png" : "image/jpeg")))) {
    throw new UploadError(FIGURES_COPY.errors.organogramType, 400);
  }

  const fileId = randomUUID().replace(/-/g, "");
  const pathname = uploadPath(userId, project.id, fileId, sanitiseName(input.name));
  const contentType = canonicalMime(kind, input.name);
  if (figure) {
    try {
      await claimFigureSlot(userId, project.id, fileId, input.figureId, organogram ? "organogram" : "photo");
    } catch (error) {
      if (error instanceof FigureError) throw new UploadError(error.message, error.status);
      throw error;
    }
  }
  await db.projectFile.create({
    data: {
      id: fileId,
      userId,
      projectId: project.id,
      kind,
      originalName: displayName(input.name),
      mime: contentType,
      bytes: input.size,
      blobPath: pathname,
      status: "pending",
      ...(figure ? { role: "figure" } : {}),
    },
  });
  return { fileId, pathname, contentType, multipart: input.size > 8 * 1024 * 1024, mode };
}

const payloadSchema = z.object({ fileId: z.string().min(1).max(64) });

export function parseClientPayload(payload: string | null): string | null {
  if (!payload) return null;
  try {
    const parsed = payloadSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data.fileId : null;
  } catch {
    return null;
  }
}

export type TokenOptions = {
  allowedContentTypes: string[];
  maximumSizeInBytes: number;
  validUntil: number;
  addRandomSuffix: false;
  allowOverwrite: false;
  tokenPayload: string;
};

/**
 * Step 2 (`onBeforeGenerateToken`): the token is only issued for the caller's own pending row, for
 * exactly the path chosen in step 1, with the declared size as the hard maximum and the row's content type.
 */
export async function authoriseUploadToken(userId: string, pathname: string, clientPayload: string | null, now = new Date()): Promise<TokenOptions> {
  if (storageMode() !== "blob") throw new UploadError(E.notSetUp, 503);
  const fileId = parseClientPayload(clientPayload);
  if (!fileId) throw new UploadError(E.invalidRequest, 400);
  const file = await db.projectFile.findFirst({
    where: { id: fileId, userId, status: "pending", createdAt: { gt: new Date(now.getTime() - PENDING_HOLD_MS) } },
    select: { id: true, kind: true, bytes: true, mime: true, blobPath: true },
  });
  if (!file || file.blobPath !== pathname || !isUploadKind(file.kind)) throw new UploadError(E.invalidRequest, 400);

  const ctx = await uploadContext(userId, file.kind, now, file.id);
  const reason = checkUploadAllowed(ctx.plan, ctx.user, {
    kind: file.kind,
    bytes: file.bytes,
    storageBytesUsed: ctx.storageBytesUsed,
    monthlyCount: ctx.monthlyCount,
  });
  if (reason) throw rejectReason(reason);

  return {
    allowedContentTypes: [file.mime],
    maximumSizeInBytes: file.bytes,
    validUntil: now.getTime() + TOKEN_TTL_MS,
    addRandomSuffix: false,
    allowOverwrite: false,
    tokenPayload: JSON.stringify({ fileId: file.id }),
  };
}

/** Most bytes the local development route accepts: the declared size, never above the plan limit for the kind. */
export function localUploadLimit(plan: PlanLimits, kind: UploadKind, declaredBytes: number): number {
  return Math.max(0, Math.min(declaredBytes, maxBytesFor(plan, kind)));
}

export type LocalUploadTarget = { fileId: string; pathname: string; maxBytes: number; contentType: string };

/**
 * Local development storage only: the caller's own recent pending row, the exact path chosen at
 * prepare time and the byte cap the route must enforce while reading the body.
 */
export async function localUploadTarget(userId: string, fileId: string, now = new Date()): Promise<LocalUploadTarget> {
  if (storageMode() !== "local") throw new UploadError(E.notSetUp, 503);
  const file = await db.projectFile.findFirst({
    where: { id: fileId, userId, status: "pending", createdAt: { gt: new Date(now.getTime() - PENDING_HOLD_MS) } },
    select: { id: true, kind: true, bytes: true, mime: true, blobPath: true },
  });
  if (!file || !isUploadKind(file.kind)) throw new UploadError(E.invalidRequest, 400);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { plan: true } });
  const plan = await getPlanConfig(user.plan);
  return { fileId: file.id, pathname: file.blobPath, maxBytes: localUploadLimit(plan, file.kind, file.bytes), contentType: file.mime };
}

/** Fails a still-pending upload (nothing was stored or counted) with a neutral message. */
export async function failPendingUpload(userId: string, fileId: string, message: string): Promise<void> {
  await db.projectFile.updateMany({ where: { id: fileId, userId, status: "pending" }, data: { status: "failed", error: message, blobUrl: "" } });
}

async function failFile(id: string, error: string, opts: { removeBlob?: string | null; keepBlob?: boolean } = {}) {
  if (opts.removeBlob) await deleteBlobs([opts.removeBlob], { fileId: id });
  await db.projectFile.update({
    where: { id },
    data: { status: "failed", error, ...(opts.keepBlob ? {} : { blobUrl: "" }) },
  });
}

/** Adds bytes to the user's storage only if the plan quota still allows it (atomic). */
async function reserveStorage(userId: string, bytes: number, quota: bigint): Promise<boolean> {
  const updated = await db.$executeRaw`
    UPDATE "User" SET "storageBytesUsed" = "storageBytesUsed" + ${BigInt(bytes)}
    WHERE "id" = ${userId} AND "storageBytesUsed" + ${BigInt(bytes)} <= ${quota}`;
  return updated === 1;
}

export type FinaliseResult = { status: FileStatus; process: boolean };

/**
 * Step 3, idempotent (client "complete" call or the Blob webhook, whichever comes first): verifies the
 * stored object (size, real type from the bytes, PDF password and page limit), then counts it toward
 * storage and marks it uploaded. A rejected upload is deleted and never charged.
 */
export async function finaliseUpload(fileId: string, opts: { userId?: string } = {}): Promise<FinaliseResult> {
  const file = await db.projectFile.findFirst({
    where: { id: fileId, ...(opts.userId ? { userId: opts.userId } : {}) },
    select: { id: true, userId: true, kind: true, bytes: true, blobPath: true, status: true },
  });
  if (!file) throw new UploadError(E.fileNotFound, 404);
  if (file.status !== "pending") return { status: file.status as FileStatus, process: false };
  if (!blobConfigured()) throw new UploadError(E.notSetUp, 503);

  const claimed = await db.projectFile.updateMany({ where: { id: file.id, status: "pending" }, data: { status: "uploaded" } });
  if (claimed.count === 0) {
    const now = await db.projectFile.findUnique({ where: { id: file.id }, select: { status: true } });
    return { status: (now?.status ?? "failed") as FileStatus, process: false };
  }

  try {
    if (!isUploadKind(file.kind)) throw new UploadError(E.typeMismatch, 400);
    const user = await db.user.findUniqueOrThrow({ where: { id: file.userId }, select: { plan: true } });
    const plan = await getPlanConfig(user.plan);
    const info = await blobInfo(file.blobPath);
    if (!info) {
      await failFile(file.id, E.uploadFailed);
      return { status: "failed", process: false };
    }
    const maxBytes = maxBytesFor(plan, file.kind);
    if (info.size > maxBytes || info.size > file.bytes) throw new UploadError(uploadReasonMessage("FILE_TOO_LARGE", E.invalidRequest), 400);
    const bytes = await readBlob(file.blobPath, maxBytes);
    if (!bytes || !(await matchesKind(file.kind, bytes))) throw new UploadError(E.typeMismatch, 400);

    let pages: number | null = null;
    if (file.kind === "pdf") {
      try {
        pages = await pdfPageCount(bytes);
      } catch (error) {
        throw new UploadError(error instanceof ExtractionError && error.code === "encrypted" ? E.encrypted : E.unreadable, 400);
      }
      if (plan.maxPdfPages > 0 && pages > plan.maxPdfPages) throw new UploadError(E.tooManyPages(plan.maxPdfPages), 400);
    }

    if (!(await reserveStorage(file.userId, info.size, plan.storageQuotaBytes))) {
      throw new UploadError(uploadReasonMessage("QUOTA_FULL", E.invalidRequest), 400, "QUOTA_FULL");
    }
    await db.projectFile.update({ where: { id: file.id }, data: { bytes: info.size, pages, blobUrl: info.url, error: null } });
    return { status: "uploaded", process: true };
  } catch (error) {
    const message = error instanceof UploadError ? error.message : E.uploadFailed;
    if (!(error instanceof UploadError)) logError("upload.finalise_failed", file.id, error);
    await failFile(file.id, message, { removeBlob: file.blobPath });
    return { status: "failed", process: false };
  }
}

function logError(event: string, fileId: string, error: unknown) {
  const name = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : error instanceof Error ? error.name : "UnknownError";
  console.error(JSON.stringify({ event, fileId, error: name }));
}

async function extract(kind: UploadKind, bytes: Uint8Array, userId: string): Promise<{ result: ExtractedFile; costUsd: number; usageEventId?: string }> {
  switch (kind) {
    case "pdf":
      return { result: await extractPdf(bytes), costUsd: 0 };
    case "docx":
      return { result: await extractDocx(bytes), costUsd: 0 };
    case "pptx":
      return { result: await extractPptx(bytes), costUsd: 0 };
    case "xlsx":
      return { result: await extractXlsx(bytes), costUsd: 0 };
    case "txt":
    case "md":
    case "csv":
      return { result: extractPlainText(bytes), costUsd: 0 };
    case "image": {
      const read = await readImage(bytes);
      const costUsd = roundUsd(estimateCostUsd(TASK_ROUTES[IMAGE_TASK].tier, read.usage));
      const usage = await db.usageEvent.create({
        data: {
          userId,
          task: IMAGE_TASK,
          provider: read.provider,
          model: read.model,
          inputTokens: read.usage.inputTokens,
          outputTokens: read.usage.outputTokens,
          cacheReadTokens: read.usage.cacheReadTokens,
          costUsd: costUsd.toFixed(6),
        },
        select: { id: true },
      });
      return { result: { text: read.text, pages: null, pageCount: null }, costUsd, usageEventId: usage.id };
    }
  }
}

function processingMessage(error: unknown): string {
  if (error instanceof ExtractionError) return error.code === "encrypted" ? E.encrypted : error.code === "no_text" ? E.noText : E.unreadable;
  if (error instanceof AIConfigError) return E.imagesUnavailable;
  if (error instanceof AIProviderError && (error.status === 401 || error.status === 403)) return E.imagesUnavailable;
  return E.processingFailed;
}

/**
 * Background step (`after()`): gate check, text extraction by kind, derived text to Blob (inline copy
 * when small), the charge, then search indexing (an indexing failure is retried at drafting). Any failure leaves the
 * file failed with a neutral message, nothing charged, and the original kept so it can be retried.
 */
export async function processProjectFile(fileId: string): Promise<FileStatus> {
  const claimed = await db.projectFile.updateMany({ where: { id: fileId, status: "uploaded" }, data: { status: "processing", error: null } });
  if (claimed.count === 0) return "failed";
  const file = await db.projectFile.findUniqueOrThrow({
    where: { id: fileId },
    select: { id: true, userId: true, projectId: true, kind: true, bytes: true, blobPath: true, blobUrl: true, role: true },
  });
  const fail = async (message: string) => {
    await failFile(file.id, message, { keepBlob: true });
    return "failed" as const;
  };
  if (!isUploadKind(file.kind)) return fail(E.processingFailed);

  if (file.role === "figure") {
    try {
      const bytes = await readBlob(file.blobPath, file.bytes + 1);
      if (!bytes) return fail(E.processingFailed);
      await processFigureFile(file, bytes);
      const ready = await db.projectFile.updateMany({ where: { id: file.id, status: "processing" }, data: { status: "ready", error: null } });
      return ready.count ? "ready" : "failed";
    } catch (error) {
      logError("upload.figure_failed", file.id, error);
      return fail(FIGURES_COPY.errors.processingFailed);
    }
  }

  try {
    const action = ACTION_FOR_KIND[file.kind];
    const check = await canPerform(file.userId, action);
    if (!check.ok) return fail(check.message);
    if (file.kind === "image" && !imageReadingAvailable()) return fail(E.imagesUnavailable);

    const bytes = await readBlob(file.blobPath, file.bytes + 1);
    if (!bytes) return fail(E.processingFailed);
    const { result, costUsd, usageEventId } = await extract(file.kind, bytes, file.userId);
    if (!result.text.trim()) return fail(E.noText);

    const stored = result.pages?.length ? joinPages(result.pages) : result.text;
    const textPath = derivedPath(file.userId, file.projectId, file.id);
    await writeTextBlob(textPath, stored);
    const ready = await db.projectFile.updateMany({
      where: { id: file.id, status: "processing" },
      data: {
        status: "ready",
        error: null,
        derivedTextPath: textPath,
        derivedText: stored.length <= INLINE_TEXT_LIMIT ? stored : null,
        extractedPreview: previewOf(stored),
        pages: result.pageCount ?? undefined,
        coinsCharged: check.cost,
      },
    });
    if (ready.count === 0) return "failed";

    try {
      await chargeAction(file.userId, action, { projectFileId: file.id, usageEventId, apiCostUsd: costUsd, coins: check.cost });
    } catch (error) {
      logError("upload.charge_failed", file.id, error);
    }

    try {
      await indexProjectFile(file.id);
    } catch (error) {
      logError("upload.index_failed", file.id, error);
    }

    // Citation details for a PDF: its own metadata, the front page, then the DOI's registry record (never guessed).
    if (file.kind === "pdf" && file.role === "material") {
      try {
        const { findCiteMeta } = await import("./cite-meta");
        const info = await readPdfInfo(bytes);
        const cite = await findCiteMeta({ pdfInfo: info, firstPage: info.firstPage || result.pages?.[0]?.text || result.text.slice(0, 4000) });
        await db.projectFile.update({ where: { id: file.id }, data: { citeMeta: cite } });
        // Embedded figures and tables with their original captions, kept within the storage the plan allows.
        const { extractPdfAssets } = await import("./pdf-assets");
        const { saveSourceAssets } = await import("@/lib/figures/source-assets");
        const name = await db.projectFile.findUniqueOrThrow({ where: { id: file.id }, select: { originalName: true } });
        const storage = await storageSummary(file.userId);
        await saveSourceAssets({ id: file.id, userId: file.userId, projectId: file.projectId, originalName: name.originalName }, cite, await extractPdfAssets(bytes), Math.max(0, storage.quotaBytes - storage.usedBytes));
      } catch (error) {
        logError("upload.cite_meta_failed", file.id, error);
      }
    }

    if (file.role === "format_guide") {
      try {
        await analyseFormatGuide(file.id);
      } catch (error) {
        logError("upload.format_guide_failed", file.id, error);
      }
    }
    try {
      const { chapterUploadReady } = await import("@/lib/full-document/runner");
      await chapterUploadReady(file.id);
    } catch (error) {
      logError("upload.chapter_resume_failed", file.id, error);
    }
    return "ready";
  } catch (error) {
    logError("upload.process_failed", file.id, error);
    return fail(processingMessage(error));
  }
}

/** Fails rows the browser or the background step never finished (no storage was counted for pending ones). */
async function expireStale(userId: string, projectId: string, now: Date) {
  const stalePending = await db.projectFile.findMany({
    where: { userId, projectId, status: "pending", createdAt: { lt: new Date(now.getTime() - PENDING_EXPIRE_MS) } },
    select: { id: true, blobPath: true },
  });
  for (const row of stalePending) {
    const moved = await db.projectFile.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "failed", error: E.uploadFailed } });
    if (moved.count) await deleteBlobs([row.blobPath], { fileId: row.id });
  }
  await db.projectFile.updateMany({
    where: { userId, projectId, status: { in: ["uploaded", "processing"] }, updatedAt: { lt: new Date(now.getTime() - PROCESSING_EXPIRE_MS) } },
    data: { status: "failed", error: E.interrupted },
  });
}

const FILE_SELECT = {
  id: true,
  kind: true,
  originalName: true,
  bytes: true,
  pages: true,
  status: true,
  error: true,
  extractedPreview: true,
  userConfirmedText: true,
  coinsCharged: true,
  blobUrl: true,
  role: true,
  citeMeta: true,
  createdAt: true,
  document: { select: { status: true } },
} satisfies Prisma.ProjectFileSelect;

type FileRow = Prisma.ProjectFileGetPayload<{ select: typeof FILE_SELECT }>;

export function toFileItem(row: FileRow): FileItem {
  const status = row.status as FileStatus;
  return {
    id: row.id,
    kind: isUploadKind(row.kind) ? row.kind : "txt",
    name: row.originalName,
    bytes: row.bytes,
    pages: row.pages,
    status,
    error: status === "failed" ? (row.error ?? E.processingFailed) : null,
    preview: status === "ready" ? row.extractedPreview : null,
    userConfirmedText: row.userConfirmedText,
    coinsCharged: row.coinsCharged,
    indexed: row.document?.status === "ready",
    retryable: status === "failed" && row.blobUrl !== "",
    role: isFileRole(row.role) ? row.role : "material",
    cite: parseCiteMeta(row.citeMeta),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function storageSummary(userId: string): Promise<StorageSummary> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { plan: true, storageBytesUsed: true } });
  const plan = await getPlanConfig(user.plan);
  return { usedBytes: Number(user.storageBytesUsed), quotaBytes: Number(plan.storageQuotaBytes) };
}

/** Files of one project for its owner (newest first), after expiring abandoned uploads. */
export async function listProjectFiles(userId: string, projectId: string, now = new Date()): Promise<FileItem[]> {
  await expireStale(userId, projectId, now);
  const rows = await db.projectFile.findMany({
    where: { userId, projectId, role: { not: "figure" }, NOT: { status: "pending", createdAt: { lt: new Date(now.getTime() - PENDING_HOLD_MS) } } },
    orderBy: { createdAt: "desc" },
    select: FILE_SELECT,
  });
  return rows.map(toFileItem);
}

/** Moves a failed (but verified) file back to uploaded so processing can run again. */
export async function retryProjectFile(userId: string, fileId: string): Promise<boolean> {
  const moved = await db.projectFile.updateMany({
    where: { id: fileId, userId, status: "failed", NOT: { blobUrl: "" } },
    data: { status: "uploaded", error: null },
  });
  return moved.count === 1;
}

export type SetRoleResult = { ok: true; analyse: boolean } | { ok: false; message: string };

/**
 * Sets a file's role. A format guide must be ready, and only one is active per project: marking a new
 * one returns the previous guide to "material". The caller reads the guide afterwards (`analyse`).
 */
export async function setFileRole(userId: string, fileId: string, role: FileRole): Promise<SetRoleResult> {
  const file = await db.projectFile.findFirst({ where: { id: fileId, userId }, select: { id: true, projectId: true, status: true, role: true } });
  if (!file) return { ok: false, message: E.fileNotFound };
  // Figure images are managed with their figure, never as sources.
  if (role === "figure" || file.role === "figure") return { ok: false, message: E.invalidRequest };
  if (role === "format_guide" && file.status !== "ready") return { ok: false, message: UPLOADS_COPY.formatGuide.notReady };
  await db.$transaction(async (tx) => {
    if (role === "format_guide") {
      await tx.projectFile.updateMany({ where: { projectId: file.projectId, role: "format_guide", NOT: { id: file.id } }, data: { role: "material" } });
    }
    await tx.projectFile.update({ where: { id: file.id }, data: { role } });
  });
  return { ok: true, analyse: role === "format_guide" };
}

const citeInput = z.object({
  title: z.string().trim().max(300),
  authors: z.string().trim().max(600),
  year: z.string().trim().max(4),
  source: z.string().trim().max(300),
  doi: z.string().trim().max(200),
});

/**
 * Saves the details the student confirmed or edited for a file's citation. Only what they typed is stored;
 * blank fields stay empty, and a document without a title, an author and a year is cited as unpublished.
 */
export async function setFileCite(userId: string, fileId: string, input: unknown): Promise<boolean> {
  const parsed = citeInput.safeParse(input);
  if (!parsed.success) return false;
  const v = parsed.data;
  const year = /^(?:1[5-9]|20)\d{2}$/.test(v.year) ? Number(v.year) : null;
  const authors = v.authors
    .split(/\s*(?:\n|;|\band\b|&)\s*/i)
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 20);
  const cite = parseCiteMeta({ authors, year, title: v.title || null, source: v.source || null, doi: v.doi || null, origin: "user", confirmed: true });
  if (!cite) return false;
  const existing = await db.projectFile.findFirst({ where: { id: fileId, userId, status: "ready" }, select: { citeMeta: true } });
  if (!existing) return false;
  const old = parseCiteMeta(existing.citeMeta);
  const saved = { ...cite, volume: old?.volume ?? null, issue: old?.issue ?? null, pages: old?.pages ?? null };
  const row = await db.projectFile.update({ where: { id: fileId }, data: { citeMeta: saved }, select: { originalName: true } });
  // The credit lines of the figures and tables taken from this document follow its details.
  const { refreshSourceCredits } = await import("@/lib/figures/source-assets");
  await refreshSourceCredits({ id: fileId, originalName: row.originalName }, saved);
  return true;
}

export async function setTextConfirmed(userId: string, fileId: string, confirmed: boolean): Promise<boolean> {
  const updated = await db.projectFile.updateMany({ where: { id: fileId, userId, status: "ready" }, data: { userConfirmedText: confirmed } });
  return updated.count === 1;
}

/** Bytes a file currently counts toward storage (only verified uploads were counted). */
export function countedBytes(row: { blobUrl: string; bytes: number }): number {
  return row.blobUrl ? row.bytes : 0;
}

/**
 * Deletes one file: stored objects first (best effort), then the row (its Document and chunks
 * cascade) and the storage it counted, in one transaction.
 */
export async function deleteProjectFile(userId: string, fileId: string): Promise<boolean> {
  const file = await db.projectFile.findFirst({
    where: { id: fileId, userId },
    select: { id: true, blobPath: true, derivedTextPath: true, blobUrl: true, bytes: true },
  });
  if (!file) return false;
  await deleteDatasetBlobs([file.id], { fileId: file.id });
  await deleteBlobs([file.blobPath, file.derivedTextPath], { fileId: file.id });
  await db.$transaction(async (tx) => {
    const removed = await tx.projectFile.deleteMany({ where: { id: file.id, userId } });
    if (removed.count) await releaseStorage(tx, userId, countedBytes(file));
  });
  return true;
}

/**
 * Deletes a project together with its files and PDF exports: stored objects first (best effort), then the
 * project (files, documents, chunks and exports cascade) and the storage they counted, in one transaction.
 */
export async function deleteProjectWithFiles(userId: string, projectId: string): Promise<number> {
  const [files, exports] = await Promise.all([
    db.projectFile.findMany({
      where: { userId, projectId },
      select: { id: true, blobPath: true, derivedTextPath: true, blobUrl: true, bytes: true },
    }),
    db.export.findMany({ where: { userId, projectId, NOT: { blobPath: null } }, select: { blobPath: true } }),
  ]);
  await deleteDatasetBlobs(files.map((f) => f.id), { projectId });
  if (files.length || exports.length) {
    await deleteBlobs(
      [...files.flatMap((f) => [f.blobPath, f.derivedTextPath]), ...exports.map((e) => e.blobPath)],
      { projectId },
    );
  }
  return db.$transaction(async (tx) => {
    const [fileRows, exportRows] = await Promise.all([
      tx.projectFile.findMany({ where: { userId, projectId }, select: { blobUrl: true, bytes: true } }),
      tx.export.findMany({ where: { userId, projectId, NOT: { blobPath: null } }, select: { bytes: true } }),
    ]);
    const counted =
      fileRows.reduce((sum, f) => sum + countedBytes(f), 0) + exportRows.reduce((sum, e) => sum + e.bytes, 0);
    const removed = await tx.project.deleteMany({ where: { id: projectId, userId } });
    if (removed.count) await releaseStorage(tx, userId, counted);
    return removed.count;
  });
}

/** Ready files of a project for drafting (name and kind for the sources list). */
export async function readyProjectFiles(userId: string, projectId: string) {
  return db.projectFile.findMany({
    where: { userId, projectId, status: "ready", role: { not: "figure" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, originalName: true, kind: true, updatedAt: true, citeMeta: true },
  });
}

