import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_LONG_EDGE, MAX_READER_BYTES, prepareImageForReading } from "../image-resize";

/** A noisy photo-like JPEG compresses poorly, like a phone photo of a logbook page. */
async function noisyJpeg(width: number, height: number, quality: number): Promise<Uint8Array> {
  const buffer = await sharp({
    create: { width, height, channels: 3, background: { r: 128, g: 128, b: 128 }, noise: { type: "gaussian", mean: 128, sigma: 60 } },
  })
    .jpeg({ quality })
    .toBuffer();
  return new Uint8Array(buffer);
}

describe("prepareImageForReading", () => {
  it("downscales and re-encodes a large upload so it fits the image reader", async () => {
    const large = await noisyJpeg(4000, 3000, 98);
    expect(large.byteLength).toBeGreaterThan(MAX_READER_BYTES);

    const prepared = await prepareImageForReading(large);
    expect(prepared.resized).toBe(true);
    expect(prepared.mediaType).toBe("image/jpeg");
    expect(prepared.bytes.byteLength).toBeLessThanOrEqual(MAX_READER_BYTES);
    const meta = await sharp(prepared.bytes).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(MAX_LONG_EDGE);
    expect(meta.width! / meta.height!).toBeCloseTo(4 / 3, 1);
  }, 60_000);

  it("re-encodes a transparent PNG with a long edge over the limit as a JPEG on white", async () => {
    const png = new Uint8Array(
      await sharp({ create: { width: 3000, height: 1000, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(),
    );
    const prepared = await prepareImageForReading(png);
    expect(prepared).toMatchObject({ resized: true, mediaType: "image/jpeg" });
    const meta = await sharp(prepared.bytes).metadata();
    expect([meta.width, meta.height]).toEqual([2000, 667]);
    expect(meta.hasAlpha).toBe(false);
  });

  it("leaves a small image unchanged", async () => {
    const small = await noisyJpeg(800, 600, 80);
    const prepared = await prepareImageForReading(small);
    expect(prepared).toEqual({ bytes: small, mediaType: "image/jpeg", resized: false });
  });

  it("rejects bytes that are not an image", async () => {
    await expect(prepareImageForReading(new TextEncoder().encode("not an image"))).rejects.toThrow();
  });
});
