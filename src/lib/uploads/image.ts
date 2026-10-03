import "server-only";
import { AIConfigError } from "@/lib/ai/errors";
import { generate } from "@/lib/ai/generate";
import { API_KEY_ENV, resolveRoute } from "@/lib/ai/models";
import { TASK_PROMPTS } from "@/lib/ai/prompts/tasks";
import type { TokenUsage } from "@/lib/ai/types";
import { prepareImageForReading } from "./image-resize";
import { imageType } from "./magic";

export const IMAGE_TASK = "image-read" as const;

export function imageReadingAvailable(): boolean {
  return Boolean(process.env[API_KEY_ENV[resolveRoute(IMAGE_TASK).provider]]?.trim());
}

export type ImageReadResult = { text: string; usage: TokenUsage; provider: string; model: string };

const NOTHING = "No readable content.";

/** Transcribes an uploaded image (Sonnet with vision). Throws `AIConfigError` when the key is missing. */
export async function readImage(bytes: Uint8Array): Promise<ImageReadResult> {
  if (!imageReadingAvailable()) throw new AIConfigError(API_KEY_ENV[resolveRoute(IMAGE_TASK).provider]);
  if (!imageType(bytes)) throw new Error("Not a supported image");
  const prepared = await prepareImageForReading(bytes);
  const result = await generate({
    task: IMAGE_TASK,
    system: TASK_PROMPTS[IMAGE_TASK],
    messages: [{ role: "user", content: "Transcribe and describe the attached image, following the rules." }],
    images: [{ mediaType: prepared.mediaType, data: Buffer.from(prepared.bytes).toString("base64") }],
  });
  const text = result.text.trim() === NOTHING ? "" : result.text.trim();
  return { text, usage: result.usage, provider: result.provider, model: result.model };
}
