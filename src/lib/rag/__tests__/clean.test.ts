import { describe, expect, it } from "vitest";
import { cleanPages, looksLikeHeading, normaliseText } from "../clean";
import { sentences } from "./fixtures";

describe("normaliseText", () => {
  it("joins hyphenated line breaks and fixes ligatures and spacing", () => {
    expect(normaliseText("signi\ufb01cant  exam-\nple\r\n\n\n\nnext")).toBe("significant example\n\nnext");
  });
});

describe("cleanPages", () => {
  const header = "Journal of Education Research 12 (2021)";
  const pages = [1, 2, 3, 4].map((page) => ({
    page,
    text: `${header.replace("12", String(10 + page))}\n${sentences(10, `Page ${page} text`)}\nPage ${page} of 4`,
  }));
  pages[3].text = `${header}\nDiscussion follows here.\n${sentences(5, "Closing")}\nAcknowledgements\nWe thank the funders.\nReferences\nSmith, J. (2020) A paper. Journal.\nJones, K. (2019) Another.`;

  const result = cleanPages(pages);

  it("removes running headers and page-number lines but keeps page numbers on pages", () => {
    expect(result.pages.map((p) => p.page)).toEqual([1, 2, 3, 4]);
    for (const p of result.pages) {
      expect(p.text).not.toContain("Journal of Education Research");
      expect(p.text).not.toMatch(/Page \d of 4/);
    }
    expect(result.pages[0].text).toContain("Page 1 text number 1");
  });

  it("drops the references section and acknowledgements", () => {
    expect(result.referencesRemoved).toBe(true);
    expect(result.pages[3].text).toContain("Discussion follows here.");
    expect(result.pages[3].text).not.toContain("Smith, J. (2020)");
    expect(result.pages[3].text).not.toContain("We thank the funders");
  });

  it("does not treat an early 'References' mention as the reference list", () => {
    const early = cleanPages([
      { page: 1, text: `References\n${sentences(20)}` },
      { page: 2, text: sentences(20) },
    ]);
    expect(early.referencesRemoved).toBe(false);
    expect(early.totalChars).toBeGreaterThan(1000);
  });
});

describe("looksLikeHeading", () => {
  it.each(["Introduction", "2.1 Data Collection", "RESULTS AND DISCUSSION", "IV. Findings"])("accepts %s", (h) => {
    expect(looksLikeHeading(h)).toBe(true);
  });
  it.each(["The results were significant.", "and the remaining participants were excluded from"])("rejects %s", (h) => {
    expect(looksLikeHeading(h)).toBe(false);
  });
});
