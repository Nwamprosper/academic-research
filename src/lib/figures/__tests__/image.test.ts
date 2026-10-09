import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { prepareFigure, FIGURE_MAX_EDGE } = await import("../image");

/** A noisy photo-like JPEG with EXIF (including a GPS block) attached. */
async function photo(width: number, height: number, blur = 0): Promise<Uint8Array> {
  const noise = Buffer.alloc(width * height * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919 + ((i / 3) | 0) * 104729) % 256;
  let image = sharp(noise, { raw: { width, height, channels: 3 } });
  if (blur) image = image.blur(blur);
  const jpeg = await image
    .jpeg()
    .withExif({ IFD0: { Make: "PhoneCo", Model: "X1" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "6/1 27/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "3/1 23/1 0/1" } })
    .toBuffer();
  return new Uint8Array(jpeg);
}

describe("prepareFigure", () => {
  it("removes EXIF and location data and keeps a JPEG photo as JPEG", async () => {
    const input = await photo(900, 700);
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await prepareFigure(input);
    const meta = await sharp(out.data).metadata();
    expect(out.mediaType).toBe("image/jpeg");
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.iptc).toBeUndefined();
    expect(Buffer.from(out.data).includes(Buffer.from("PhoneCo"))).toBe(false);
    expect(out.warnings).toEqual([]);
  });

  it("shrinks very large images and warns about small and blurred ones", async () => {
    const large = await prepareFigure(await photo(2600, 1300));
    expect(Math.max(large.width, large.height)).toBe(FIGURE_MAX_EDGE);
    expect((await prepareFigure(await photo(300, 200))).warnings).toContain("small");
    expect((await prepareFigure(await photo(900, 700, 12))).warnings).toContain("blurry");
  });

  it("keeps PNG charts as PNG and rejects files that are not images", async () => {
    const png = await sharp({ create: { width: 640, height: 480, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer();
    expect((await prepareFigure(new Uint8Array(png))).mediaType).toBe("image/png");
    await expect(prepareFigure(new TextEncoder().encode("%PDF-1.7 not an image"))).rejects.toThrow();
  });
});
