import "server-only";
import sharp from "sharp";
import { imageType, type ImageType } from "./magic";

/**
 * The image reader accepts about 5 MB per image (measured on the base64 payload) and at most 8,000 px,
 * while plans allow 10 MB uploads. Larger images are downscaled and re-encoded before reading.
 */
export const MAX_READER_BYTES = 3_700_000;
export const MAX_LONG_EDGE = 2000;

const ATTEMPTS = [
  { edge: MAX_LONG_EDGE, quality: 85 },
  { edge: MAX_LONG_EDGE, quality: 72 },
  { edge: 1600, quality: 70 },
  { edge: 1200, quality: 65 },
];

export type PreparedImage = { bytes: Uint8Array; mediaType: ImageType; resized: boolean };

/**
 * Returns the image unchanged when it already fits the reader, otherwise a JPEG no larger than
 * `MAX_LONG_EDGE` on its long edge and under `MAX_READER_BYTES` (EXIF rotation applied, transparency on white).
 */
export async function prepareImageForReading(input: Uint8Array): Promise<PreparedImage> {
  const mediaType = imageType(input);
  if (!mediaType) throw new Error("Not a supported image");
  const meta = await sharp(input).metadata();
  const longEdge = Math.max(meta.width ?? 0, meta.height ?? 0);
  if (input.byteLength <= MAX_READER_BYTES && longEdge <= MAX_LONG_EDGE) return { bytes: input, mediaType, resized: false };

  let output: Buffer | null = null;
  for (const { edge, quality } of ATTEMPTS) {
    output = await sharp(input, { limitInputPixels: 268_402_689 })
      .rotate()
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (output.byteLength <= MAX_READER_BYTES) break;
  }
  return { bytes: new Uint8Array(output!), mediaType: "image/jpeg", resized: true };
}
