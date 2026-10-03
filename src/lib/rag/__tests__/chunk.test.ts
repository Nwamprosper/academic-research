import { describe, expect, it } from "vitest";
import { chunkAbstract, chunkPages, splitBlocks, splitSentences } from "../chunk";
import { estimateTokens } from "../tokens";
import { sentences } from "./fixtures";

describe("splitSentences", () => {
  it("splits on sentence boundaries", () => {
    expect(splitSentences("First one. Second one? Third (yes). 4 more.")).toEqual([
      "First one.",
      "Second one?",
      "Third (yes).",
      "4 more.",
    ]);
  });
});

describe("splitBlocks", () => {
  it("separates headings from paragraphs and honours blank lines", () => {
    const blocks = splitBlocks("2. Methods\nWe recruited pupils from\nten schools.\n\nData were analysed.");
    expect(blocks).toEqual([
      { kind: "heading", text: "2. Methods" },
      { kind: "paragraph", text: "We recruited pupils from ten schools." },
      { kind: "paragraph", text: "Data were analysed." },
    ]);
  });
});

describe("chunkPages", () => {
  const pages = [
    { page: 1, text: `Introduction\n\n${sentences(30, "Prior work")}` },
    { page: 2, text: `${sentences(30, "Prior work continued")}` },
    { page: 3, text: `Methods\n\n${sentences(25, "The sample")}\n\n${sentences(25, "The survey")}` },
    { page: 4, text: `Results\n\n${sentences(40, "The effect")}` },
  ];
  const chunks = chunkPages(pages);

  it("keeps chunks within the token bounds", () => {
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) {
      expect(c.tokenCount).toBeLessThanOrEqual(880);
      expect(c.tokenCount).toBe(estimateTokens(c.text));
    }
    const bodies = chunks.slice(0, -1).filter((c, i) => chunks[i + 1].section === c.section);
    for (const c of bodies) expect(c.tokenCount).toBeGreaterThanOrEqual(400);
  });

  it("numbers chunks sequentially and records pages and sections", () => {
    expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i));
    expect(chunks[0]).toMatchObject({ page: 1, section: "Introduction" });
    const methods = chunks.find((c) => c.section === "Methods");
    expect(methods?.page).toBe(3);
    const results = chunks.filter((c) => c.section === "Results");
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((c) => c.page === 4 && c.pageEnd === 4)).toBe(true);
  });

  it("spans pages when a section continues", () => {
    expect(chunks.some((c) => c.page === 1 && c.pageEnd === 2)).toBe(true);
  });

  it("overlaps consecutive chunks within a section but not across sections", () => {
    const intro = chunks.filter((c) => c.section === "Introduction");
    expect(intro.length).toBeGreaterThan(1);
    const lastSentence = splitSentences(intro[0].text).at(-1)!;
    const firstSentence = splitSentences(intro[1].text)[0];
    expect(intro[0].text).toContain(firstSentence);
    expect(intro[1].text).toContain(lastSentence);
    expect(estimateTokens(intro[1].text.slice(0, intro[1].text.indexOf(lastSentence) + lastSentence.length))).toBeLessThanOrEqual(90);

    const firstMethods = chunks.find((c) => c.section === "Methods")!;
    expect(firstMethods.text.startsWith("The sample number 1 ")).toBe(true);
  });

  it("splits a single oversized paragraph", () => {
    const big = chunkPages([{ page: 7, text: sentences(120) }]);
    expect(big.length).toBeGreaterThan(2);
    expect(big.every((c) => c.tokenCount <= 880 && c.page === 7)).toBe(true);
  });
});

describe("chunkAbstract", () => {
  it("strips markup and the leading label, with no page", () => {
    const [c] = chunkAbstract("<jats:p>Abstract: This study examines reading gains.</jats:p>");
    expect(c).toMatchObject({ index: 0, page: null, pageEnd: null, section: "Abstract", text: "This study examines reading gains." });
  });

  it("returns nothing for an empty abstract", () => {
    expect(chunkAbstract("  ")).toEqual([]);
  });
});
