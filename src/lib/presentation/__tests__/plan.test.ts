import { describe, expect, it } from "vitest";
import type { DeckImage } from "../layout-types";
import { buildPlanMessage, DEFAULT_DECK_OPTIONS, normaliseOptions, numbersIn, parseDeckPlan, resolvePlan, unknownNumbers, type DeckPlan } from "../plan";
import { numberBlocks, type SourceBlock } from "../source-doc";

const png = (id: string): DeckImage => ({ id, data: new Uint8Array([1]), mediaType: "image/png", width: 100, height: 50 });

const blocks: SourceBlock[] = numberBlocks([
  { type: "heading", level: 1, text: "Malaria study" },
  { type: "paragraph", text: "We enrolled 200 women, of whom 36.5% had malaria." },
  { type: "image", imageId: "img1", caption: "Figure 1: Clinic entrance" },
  { type: "table", header: ["Group", "n"], rows: [["A", "120"], ["B", "80"]], caption: "Table 1: Groups" },
  { type: "heading", level: 1, text: "Methods" },
  { type: "paragraph", text: "Blood tests were taken." },
]);

const empty = { paragraphs: [], cards: [], steps: [], imageIds: [], tableBlockId: "", notes: "", sourceBlocks: [] };
const plan = (slides: Partial<DeckPlan["slides"][number]>[]): DeckPlan => ({
  title: "Malaria in pregnancy",
  subtitle: "A clinic study",
  slides: slides.map((s) => ({ layout: "text", title: "Slide", ...empty, ...s })) as DeckPlan["slides"],
});
const doc = { blocks, images: [png("img1"), png("img2")], skippedImages: [{ reason: "too small", name: "img9" }] };

describe("numbers", () => {
  it("compares figures without thousands commas and ignores single digits", () => {
    expect(numbersIn("1,200 women, 36.5% and 3 clinics")).toEqual(["1200", "36.5"]);
    expect(unknownNumbers("About 250 women", new Set(["200"]))).toEqual(["250"]);
  });
});

describe("resolvePlan", () => {
  it("adds cover and closing, copies the table and the image caption from the document", () => {
    const { slides, note } = resolvePlan(
      plan([
        { layout: "text", title: "Who took part", paragraphs: ["We enrolled 200 women."], sourceBlocks: ["b2"] },
        { layout: "diagram", title: "The clinic", imageIds: ["img1"] },
        { layout: "table", title: "Groups", tableBlockId: "b4" },
      ]),
      doc,
      DEFAULT_DECK_OPTIONS,
    );
    expect(slides.map((s) => s.layout)).toEqual(["cover", "text", "diagram", "table", "closing"]);
    expect(slides[2]).toMatchObject({ layout: "diagram", caption: "Figure 1: Clinic entrance" });
    expect(slides[3]).toMatchObject({ header: ["Group", "n"], rows: [["A", "120"], ["B", "80"]] });
    expect(slides[1].sources).toEqual(["b2"]);
    expect(note.imagesUsed).toEqual(["Figure 1: Clinic entrance"]);
    expect(note.imagesSkipped).toEqual([{ name: "img9", reason: "too small" }, { name: "img2", reason: "not placed on a slide" }]);
  });

  it("removes text that quotes a figure the document does not contain", () => {
    const { slides, note } = resolvePlan(plan([{ title: "Result", paragraphs: ["36.5% had malaria.", "Exactly 91% recovered."] }, { title: "Invented", paragraphs: ["Cost was 5000 naira."] }]), doc, DEFAULT_DECK_OPTIONS);
    expect(slides.map((s) => s.layout)).toEqual(["cover", "text", "closing"]);
    expect(slides[1]).toMatchObject({ paragraphs: ["36.5% had malaria."] });
    expect(note.removed.join(" ")).toContain("91");
    expect(note.removed.join(" ")).toContain("5000");
  });

  it("falls back to text when a layout's image or table is missing, and never reuses an image", () => {
    const { slides, note } = resolvePlan(
      plan([
        { layout: "split", title: "Photo", paragraphs: ["The entrance."], imageIds: ["nope"] },
        { layout: "table", title: "Bad table", paragraphs: ["Groups were compared."], tableBlockId: "b1" },
        { layout: "full-photo", title: "One", imageIds: ["img1"] },
        { layout: "diagram", title: "Again", paragraphs: ["Same image."], imageIds: ["img1"] },
      ]),
      doc,
      DEFAULT_DECK_OPTIONS,
    );
    expect(slides.slice(1, -1).map((s) => s.layout)).toEqual(["text", "text", "full-photo", "text"]);
    expect(note.assumptions.join(" ")).toContain("shown as text");
  });

  it("trims to the requested slide count and records assumptions", () => {
    const many = plan(Array.from({ length: 8 }, (_, i) => ({ title: `S${i}`, paragraphs: ["Blood tests were taken."] })));
    const { slides, note } = resolvePlan(many, doc, { slideCount: 7, focus: "methods", tone: "formal" });
    expect(slides).toHaveLength(7);
    expect(note.assumptions.join(" ")).toContain("methods");
    expect(note.assumptions.join(" ")).toContain("formal");
  });

  it("marks genuinely missing information with [to be added] and says so", () => {
    const { note } = resolvePlan(plan([{ title: "Funding", paragraphs: ["Funding: [to be added]"] }]), doc, DEFAULT_DECK_OPTIONS);
    expect(note.assumptions.join(" ")).toContain("[to be added]");
  });
});

describe("options and parsing", () => {
  it("normalises skipped or odd answers to smart defaults", () => {
    expect(normaliseOptions(undefined)).toEqual(DEFAULT_DECK_OPTIONS);
    expect(normaliseOptions({ slideCount: "12", focus: " results <b> ", tone: "persuasive" })).toEqual({ slideCount: 12, focus: "results b", tone: "persuasive" });
    expect(normaliseOptions({ slideCount: 500, tone: "angry" })).toMatchObject({ slideCount: 30, tone: "plain" });
  });

  it("parses fenced plan JSON and rejects the rest", () => {
    const json = JSON.stringify(plan([{ title: "A", paragraphs: ["x"] }]));
    expect(parseDeckPlan("```json\n" + json + "\n```")).not.toBeNull();
    expect(parseDeckPlan("nope")).toBeNull();
  });

  it("puts tone, focus and blocks in the request, and no focus text when skipped", () => {
    const message = buildPlanMessage({ blocksText: "[b1] Hi", shortened: false, options: { slideCount: 12, focus: "results", tone: "technical" }, structured: true, imageCount: 0, blockCount: 1 });
    expect(message).toContain("exactly 10 content slides");
    expect(message).toContain("<focus>results</focus>");
    expect(message).toContain("do not use image layouts");
    expect(buildPlanMessage({ blocksText: "[b1] Hi", shortened: false, options: DEFAULT_DECK_OPTIONS, structured: false, imageCount: 2, blockCount: 1 })).not.toContain("<focus>");
  });
});

describe("parseDeckPlan tolerance", () => {
  it("cuts over-long lists instead of refusing the whole plan", () => {
    const slide = { layout: "text", title: "A", paragraphs: ["a", "b", "c"], cards: [], steps: [], imageIds: [], tableBlockId: "", notes: "", sourceBlocks: Array.from({ length: 80 }, (_, i) => `b${i}`) };
    const parsed = parseDeckPlan(JSON.stringify({ title: "T", subtitle: "", slides: Array.from({ length: 40 }, () => slide) }));
    expect(parsed).not.toBeNull();
    expect(parsed!.slides).toHaveLength(30);
    expect(parsed!.slides[0].paragraphs).toEqual(["a", "b"]);
    expect(parsed!.slides[0].sourceBlocks).toHaveLength(80);
  });
});
