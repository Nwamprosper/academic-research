import { readFileSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildDesignedPptx, splitTables } from "../build-deck";
import { pickModes } from "../deck-modes";
import { DEFAULT_DECK_THEME, type DeckTheme } from "../deck-theme";
import { fitImage, TABLE_MAX_ROWS } from "../layouts";
import type { DeckImage, LayoutSlide } from "../layout-types";

// 1x1 PNG.
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const image = (id: string, width = 400, height = 200): DeckImage => ({ id, data: PNG, mediaType: "image/png", width, height, caption: `Caption ${id}` });

const SLIDES: LayoutSlide[] = [
  { layout: "cover", title: "Malaria in pregnancy", subtitle: "A clinic study", byline: ["Ada Obi"] },
  { layout: "text", title: "Background", paragraphs: ["Malaria remains common.", "Pregnant women are at risk."], notes: "Introduce." },
  { layout: "cards", title: "Findings", cards: [{ heading: "A", body: "One" }, { heading: "B", body: "Two" }, { heading: "C", body: "Three" }] },
  { layout: "split", title: "Site", paragraphs: ["The clinic."], images: [image("img1"), image("img2")] },
  { layout: "full-photo", title: "Entrance", caption: "Clinic entrance", image: image("img3") },
  { layout: "gallery", title: "Gallery", images: [image("img4"), image("img5"), image("img6"), image("img7")] },
  { layout: "diagram", title: "Flow", image: image("img8", 1200, 300), caption: "Figure 1" },
  { layout: "process", title: "Method", steps: [{ heading: "Recruit", body: "200 women" }, { heading: "Test" }, { heading: "Analyse" }] },
  { layout: "table", title: "Results", header: ["Group", "n"], rows: [["A", "10"], ["B", "20"]] },
  { layout: "closing", title: "Thank you", subtitle: "Questions?" },
];

describe("designed deck", () => {
  it("builds a 16:9 .pptx with one slide per layout, editable text and embedded images", async () => {
    const buffer = await buildDesignedPptx({ title: "Malaria in pregnancy", slides: SLIDES });
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    expect(slideFiles).toHaveLength(SLIDES.length);
    expect(Object.keys(zip.files).some((n) => n.startsWith("ppt/media/"))).toBe(true);
    const presentation = await zip.file("ppt/presentation.xml")!.async("string");
    expect(presentation).toContain('cx="12192000"');
    const second = await zip.file("ppt/slides/slide2.xml")!.async("string");
    expect(second).toContain("Malaria remains common.");
    expect(second).toContain("Georgia");
    // Footer: deck title and slide number on every slide except the cover.
    expect(second).toContain("Malaria in pregnancy");
    const cover = await zip.file("ppt/slides/slide1.xml")!.async("string");
    expect(cover).not.toMatch(/<a:t>1<\/a:t>/);
    expect(await zip.file("ppt/notesSlides/notesSlide2.xml")!.async("string")).toContain("Introduce.");
  });

  it("takes every colour from the theme", async () => {
    const theme: DeckTheme = { ...DEFAULT_DECK_THEME, palette: { ...DEFAULT_DECK_THEME.palette, deep: "123456", accent: "abcdef" } };
    const zip = await JSZip.loadAsync(await buildDesignedPptx({ title: "T", slides: SLIDES }, theme));
    const first = (await zip.file("ppt/slides/slide1.xml")!.async("string")).toLowerCase();
    expect(first).toContain("123456");
    expect(first).not.toContain("10343a");
  });

  it("keeps colour and font literals out of the layout code", () => {
    const source = readFileSync(join(__dirname, "..", "layouts.ts"), "utf8");
    expect(source).not.toMatch(/["'#][0-9a-fA-F]{6}["']/);
    expect(source).not.toMatch(/Georgia|Arial/);
  });

  it("alternates dark and light, with cover and closing dark", () => {
    const modes = pickModes(SLIDES);
    expect(modes[0]).toBe("dark");
    expect(modes[modes.length - 1]).toBe("dark");
    expect(modes[1]).toBe("light");
    expect(modes[2]).toBe("dark");
    expect(modes[3]).toBe("light");
  });

  it("fits an image inside its box without cropping or stretching", () => {
    const at = fitImage({ width: 1200, height: 300 }, { x: 1, y: 1, w: 6, h: 4 });
    expect(at.w / at.h).toBeCloseTo(4);
    expect(at.w).toBeLessThanOrEqual(6);
    expect(at.h).toBeLessThanOrEqual(4);
  });

  it("splits a long table across slides", () => {
    const rows = Array.from({ length: TABLE_MAX_ROWS + 3 }, (_, i) => [`r${i}`, String(i)]);
    const out = splitTables([{ layout: "table", title: "Data", header: ["a", "b"], rows }]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ title: "Data (1/2)" });
    expect(out.flatMap((s) => (s.layout === "table" ? s.rows : []))).toHaveLength(rows.length);
  });
});
