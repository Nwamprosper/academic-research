import { describe, expect, it } from "vitest";
import { blockText, blocksFromHtml, blocksFromPlainText, hasStructure, numberBlocks, serializeBlocks } from "../source-doc";

const HTML =
  "<h1>Malaria study</h1><p>We studied 200 women &amp; their children.</p><ul><li>Cross-sectional</li><li>Clinic based</li></ul>" +
  '<p><img src="img:img1" alt="Clinic map" /></p><p>Figure 1: Map of the clinic.</p>' +
  "<p>Table 1: Results</p><table><tr><th>Group</th><th>n</th></tr><tr><td><p>A</p></td><td>10</td></tr></table>" +
  '<h2>Methods</h2><p>Blood tests.</p><p>Figure 2: Flow.</p><p><img src="img:img2" /></p>';

describe("blocksFromHtml", () => {
  const blocks = numberBlocks(blocksFromHtml(HTML));

  it("reads headings, paragraphs, lists and tables in order", () => {
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "list", "image", "paragraph", "paragraph", "table", "heading", "paragraph", "paragraph", "image"]);
    expect(blocks[1]).toMatchObject({ text: "We studied 200 women & their children." });
    expect(blocks[2]).toMatchObject({ items: ["Cross-sectional", "Clinic based"] });
    expect(blocks[6]).toMatchObject({ header: ["Group", "n"], rows: [["A", "10"]], caption: "Table 1: Results" });
  });

  it("pairs figure captions with images, below or above, and keeps alt text", () => {
    expect(blocks[3]).toMatchObject({ imageId: "img1", caption: "Figure 1: Map of the clinic.", alt: "Clinic map" });
    expect(blocks[10]).toMatchObject({ imageId: "img2", caption: "Figure 2: Flow." });
  });
});

describe("blocksFromPlainText", () => {
  it("finds numbered and capitalised headings and joins wrapped lines", () => {
    const blocks = blocksFromPlainText("1. Introduction\n\nMalaria is common in\nthe region.\n\nMETHODS\n\n- Blood tests\n- Interviews");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "heading", "list"]);
    expect(blocks[1]).toMatchObject({ text: "Malaria is common in the region." });
  });

  it("splits one huge run of text into paragraph-sized pieces", () => {
    const sentence = "The clinic saw many patients during the year. ";
    const blocks = blocksFromPlainText(sentence.repeat(120));
    expect(blocks.length).toBeGreaterThan(3);
    expect(blocks.every((b) => b.type === "paragraph" && b.text.length < 1500)).toBe(true);
  });
});

describe("serializeBlocks", () => {
  it("labels blocks by id and shortens long paragraphs to fit", () => {
    const blocks = numberBlocks(blocksFromPlainText(`Intro\n\n${"word ".repeat(2000)}\n\n${"other ".repeat(2000)}`));
    const full = serializeBlocks(blocks, 100_000);
    expect(full.text).toContain("[b2]");
    const tight = serializeBlocks(blocks, 1_200);
    expect(tight.shortened).toBe(true);
    expect(tight.text.length).toBeLessThanOrEqual(1_200);
  });

  it("reports structure and block text", () => {
    const blocks = numberBlocks(blocksFromHtml(HTML));
    expect(hasStructure(blocks)).toBe(true);
    expect(blockText(blocks[6])).toContain("Results");
  });
});

describe("promoteHeadings", () => {
  const p = (text: string) => ({ type: "paragraph" as const, text });
  it("reads numbered and all-capital lines as headings when the document has no heading styles", async () => {
    const { promoteHeadings } = await import("../source-doc");
    const out = promoteHeadings([p("15. Search"), p("Users type a topic."), p("16. Payment & Subscription"), p("Paystack will be used.")]);
    expect(out.map((b) => b.type)).toEqual(["heading", "paragraph", "heading", "paragraph"]);
  });

  it("leaves real headings, and documents with a single stray candidate, alone", async () => {
    const { promoteHeadings } = await import("../source-doc");
    const real = [{ type: "heading" as const, level: 1, text: "A" }, { type: "heading" as const, level: 1, text: "B" }, p("7. Not touched")];
    expect(promoteHeadings(real)).toBe(real);
    const stray = [p("Intro text here."), p("NOTE"), p("More text.")];
    expect(promoteHeadings(stray)).toBe(stray);
  });
});
