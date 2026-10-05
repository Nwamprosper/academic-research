import "server-only";
import { AIConfigError, AIProviderError } from "@/lib/ai/errors";
import { generate } from "@/lib/ai/generate";
import { API_KEY_ENV, resolveRoute, TASK_ROUTES } from "@/lib/ai/models";
import { TASK_PROMPTS } from "@/lib/ai/prompts/tasks";
import { getPlanConfig } from "@/lib/billing/config";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { db } from "@/lib/db";
import { prepareImageForReading } from "@/lib/uploads/image-resize";
import { imageType } from "@/lib/uploads/magic";
import { parsePhotoReading, type PhotoReading } from "./photo";
import { DAILY_PHOTO_LIMIT, MAX_PHOTOS_PER_READ } from "./types";

export const CORRECTION_READ_TASK = "correction-read" as const;
const DAY_MS = 24 * 60 * 60 * 1000;
const P = CORRECTIONS_COPY.screen.photo;

export type PhotoResult = { ok: true; reading: PhotoReading } | { ok: false; message: string };
export type ReadPhotosResult = { ok: true; photos: PhotoResult[] } | { ok: false; message: string; status: number; upgrade?: boolean };

/** Whether the user's plan may read photos (images are an upload kind on Student and Pro). */
export async function canReadPhotos(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true, planStatus: true } });
  if (!user || user.planStatus === "lapsed") return false;
  return (await getPlanConfig(user.plan)).uploadKinds.includes("image");
}

/**
 * Reads photos of marked pages: the printed text (to find the section) and the handwritten notes (what
 * the supervisor asked for). Photos are not kept. Checks the plan, the photo size and a daily limit.
 */
export async function readCorrectionPhotos(userId: string, photos: Uint8Array[]): Promise<ReadPhotosResult> {
  if (!photos.length) return { ok: false, message: P.notImage, status: 400 };
  if (photos.length > MAX_PHOTOS_PER_READ) return { ok: false, message: P.tooMany(MAX_PHOTOS_PER_READ), status: 400 };
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true, planStatus: true } });
  const plan = user ? await getPlanConfig(user.plan) : null;
  if (!user || !plan || user.planStatus === "lapsed" || !plan.uploadKinds.includes("image")) return { ok: false, message: P.locked, status: 402, upgrade: true };
  if (photos.some((p) => p.byteLength > plan.maxImageBytes)) return { ok: false, message: P.tooBig, status: 413 };
  if (photos.some((p) => !imageType(p))) return { ok: false, message: P.notImage, status: 415 };
  if (!process.env[API_KEY_ENV[resolveRoute(CORRECTION_READ_TASK).provider]]?.trim()) return { ok: false, message: P.unavailable, status: 503 };

  const today = await db.usageEvent.count({ where: { userId, task: CORRECTION_READ_TASK, createdAt: { gt: new Date(Date.now() - DAY_MS) } } });
  if (today + photos.length > DAILY_PHOTO_LIMIT) return { ok: false, message: P.dailyLimit, status: 429 };

  const results = await Promise.all(photos.map((bytes) => readOne(userId, bytes)));
  return { ok: true, photos: results };
}

async function readOne(userId: string, bytes: Uint8Array): Promise<PhotoResult> {
  try {
    const prepared = await prepareImageForReading(bytes);
    const result = await generate({
      task: CORRECTION_READ_TASK,
      system: TASK_PROMPTS[CORRECTION_READ_TASK],
      messages: [{ role: "user", content: "Read the attached marked page, following the rules." }],
      images: [{ mediaType: prepared.mediaType, data: Buffer.from(prepared.bytes).toString("base64") }],
    });
    await db.usageEvent
      .create({
        data: {
          userId,
          task: CORRECTION_READ_TASK,
          provider: result.provider,
          model: result.model,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          cacheReadTokens: result.usage.cacheReadTokens,
          costUsd: roundUsd(estimateCostUsd(TASK_ROUTES[CORRECTION_READ_TASK].tier, result.usage)).toFixed(6),
        },
      })
      .catch(() => {});
    const reading = parsePhotoReading(result.text);
    return reading ? { ok: true, reading } : { ok: false, message: P.unreadable };
  } catch (error) {
    const unavailable = error instanceof AIConfigError || (error instanceof AIProviderError && (error.status === 401 || error.status === 403));
    console.error(JSON.stringify({ event: "corrections.photo_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return { ok: false, message: unavailable ? P.unavailable : P.unreadable };
  }
}
