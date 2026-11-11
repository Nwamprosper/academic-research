import { Document, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import JSZip from "jszip";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { extractDocxStructure } from "@/lib/uploads/docx-structure";
import { buildDesignedPptx } from "../build-deck";
import { decodeDeckOptions, encodeDeckFormat, resolvePlan, type DeckPlan } from "../plan";
import { dehydrateSlides, hydrateSlides, parseStoredDeck, type StoredDeck } from "../stored-deck";

async function sampleDocx(): Promise<Uint8Array> {
  const png = await sharp({ create: { width: 300, height: 150, channels: 3, background: { r: 228, g: 121, b: 58 } } }).png().toBuffer();
  const icon = await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer();
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: "Malaria in pregnancy", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun("We enrolled 200 women at one clinic.")] }),
          new Paragraph({ children: [new ImageRun({ type: "png", data: png, transformation: { width: 300, height: 150 } })] }),
          new Paragraph({ children: [new TextRun("Figure 1: Clinic flow chart")] }),
          new Paragraph({ children: [new ImageRun({ type: "png", data: icon, transformation: { width: 16, height: 16 } })] }),
          new Paragraph({ text: "Methods", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "Blood tests were taken." }),
          new Table({ rows: [new TableRow({ children: ["Group", "n"].map((x) => new TableCell({ children: [new Paragraph(x)] })) }), new TableRow({ children: ["A", "120"].map((x) => new TableCell({ children: [new Paragraph(x)] })) })] }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

describe("docx → slides, without the model", () => {
  it("reads structure, keeps the real figure, skips the icon, and builds an editable deck", async () => {
    const doc = await extractDocxStructure(await sampleDocx());
    expect(doc.blocks.map((b) => b.type)).toEqual(expect.arrayContaining(["heading", "paragraph", "image", "table"]));
    expect(doc.images).toHaveLength(1);
    expect(doc.skippedImages.map((s) => s.reason).join()).toContain("too small");
    const figure = doc.blocks.find((b) => b.type === "image");
    expect(figure).toMatchObject({ caption: "Figure 1: Clinic flow chart" });
    const table = doc.blocks.find((b) => b.type === "table")!;

    const plan: DeckPlan = {
      title: "Malaria in pregnancy",
      subtitle: "",
      slides: [
        { layout: "diagram", title: "Clinic flow", paragraphs: [], cards: [], steps: [], imageIds: [doc.images[0].id], tableBlockId: "", notes: "", sourceBlocks: [] },
        { layout: "table", title: "Groups", paragraphs: [], cards: [], steps: [], imageIds: [], tableBlockId: table.id, notes: "", sourceBlocks: [] },
      ],
    };
    const options = decodeDeckOptions(encodeDeckFormat({ slideCount: null, tone: "plain" }), "");
    const resolved = resolvePlan(plan, doc, options);

    // Stored form keeps no picture bytes; the file's own images bring them back.
    const stored: StoredDeck = { version: 2, designed: true, title: resolved.title, fileId: "f1", slides: dehydrateSlides(resolved.slides), note: resolved.note };
    expect(JSON.stringify(stored)).not.toContain("data\":");
    const back = parseStoredDeck(JSON.stringify(stored))!;
    const { slides, missing } = hydrateSlides(back.slides, doc.images);
    expect(missing).toBe(0);
    const zip = await JSZip.loadAsync(await buildDesignedPptx({ title: stored.title, slides }));
    expect(Object.keys(zip.files).filter((n) => /^ppt\/media\/.+\.(png|jpe?g)$/.test(n))).toHaveLength(1);
    expect(await zip.file("ppt/slides/slide3.xml")!.async("string")).toContain("120");
  });

  it("keeps slides readable when the original pictures are gone", () => {
    const stored = dehydrateSlides([{ layout: "split", title: "Site", paragraphs: ["The clinic."], images: [{ id: "img1", data: new Uint8Array([1]), mediaType: "image/png", width: 10, height: 10 }] }]);
    const { slides, missing } = hydrateSlides(stored, []);
    expect(missing).toBe(1);
    expect(slides).toEqual([expect.objectContaining({ layout: "text", paragraphs: ["The clinic."] })]);
  });

  it("round-trips the slide count and tone, and falls back to defaults", () => {
    expect(decodeDeckOptions(encodeDeckFormat({ slideCount: 12, tone: "formal" }), " results ")).toEqual({ slideCount: 12, tone: "formal", focus: "results" });
    expect(decodeDeckOptions("ink", null)).toEqual({ slideCount: null, tone: "plain", focus: "" });
    expect(parseStoredDeck(JSON.stringify({ version: 1, title: "old", style: "studio", slides: [] }))).toBeNull();
  });
});
