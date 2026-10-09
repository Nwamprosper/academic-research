import "server-only";
import sharp from "sharp";
import { imageType } from "@/lib/uploads/magic";

/** Long edge of a stored figure: sharp in print at full text width, small enough for exports. */
export const FIGURE_MAX_EDGE = 2000;
/** Below this long edge an image prints visibly soft. */
export const SMALL_EDGE = 600;
/** Above these, the original is "huge" (it is still accepted and compressed). */
export const HUGE_EDGE = 5000;
export const HUGE_BYTES = 6 * 1024 * 1024;
/** Edge-strength (Laplacian standard deviation) below which a photo is probably blurred. */
export const BLUR_THRESHOLD = 6;

export type QualityWarning = "small" | "huge" | "blurry";

export type PreparedFigure = {
  data: Uint8Array;
  mediaType: "image/png" | "image/jpeg";
  width: number;
  height: number;
  warnings: QualityWarning[];
};

/**
 * Re-encodes an uploaded figure: EXIF orientation applied, then every metadata block (EXIF with GPS
 * location, IPTC, XMP, ICC beyond sRGB) dropped, resized to at most `FIGURE_MAX_EDGE` and compressed.
 * PNG stays PNG (charts and screenshots keep sharp edges and transparency); photos become JPEG.
 */
export async function prepareFigure(input: Uint8Array): Promise<PreparedFigure> {
  const type = imageType(input);
  if (!type) throw new Error("Not a supported image");
  const meta = await sharp(input).metadata();
  const oriented = (meta.orientation ?? 1) >= 5;
  const width0 = (oriented ? meta.height : meta.width) ?? 0;
  const height0 = (oriented ? meta.width : meta.height) ?? 0;
  const longEdge = Math.max(width0, height0);

  const warnings: QualityWarning[] = [];
  if (longEdge < SMALL_EDGE) warnings.push("small");
  if (longEdge > HUGE_EDGE || input.byteLength > HUGE_BYTES) warnings.push("huge");

  const base = sharp(input, { limitInputPixels: 268_402_689 })
    .rotate()
    .resize({ width: FIGURE_MAX_EDGE, height: FIGURE_MAX_EDGE, fit: "inside", withoutEnlargement: true });
  const png = type === "image/png";
  const { data, info } = png
    ? await base.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer({ resolveWithObject: true })
    : await base.flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });

  if (!png && !warnings.includes("small") && (await edgeStrength(data)) < BLUR_THRESHOLD) warnings.push("blurry");
  return { data: new Uint8Array(data), mediaType: png ? "image/png" : "image/jpeg", width: info.width, height: info.height, warnings };
}

/** Standard deviation of a Laplacian over a 512 px greyscale copy: low means few sharp edges. */
export async function edgeStrength(bytes: Uint8Array): Promise<number> {
  const stats = await sharp(bytes)
    .greyscale()
    .resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 })
    .stats();
  return stats.channels[0]?.stdev ?? 0;
}
