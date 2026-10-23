import { describe, expect, it } from "vitest";
import { validateCitations } from "@/lib/ai/citations";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import { fileSourceKey } from "@/lib/rag/types";
import { chapterHeading, IT_REPORT_CHAPTERS, NO_REFERENCES_PLACEHOLDER } from "../chapters";
import {
  findChapter,
  joinChapters,
  normaliseRewrittenChapter,
  replaceChapter,
  rewritableChapters,
  splitChapters,
  validationOptionsFor,
} from "../report";

const REPORT = [
  "## Chapter 1: Introduction and objectives of the training",
  "The Students Industrial Work Experience Scheme exposes students to practice. I trained at [Name of organisation].",
  "## Chapter 2: Description of the organisation",
  "The organisation is located in Lagos [F1:c0].",
  "### Units",
  "It has several units. [Organisational structure]",
  "## Chapter 3: Training activities and experience",
  "I maintained servers and configured network switches every week during the placement.",
  "## References",
  NO_REFERENCES_PLACEHOLDER,
].join("\n\n");

describe("IT report chapter config", () => {
  it("has five numbered chapters and a References section with unique ids and guidance", () => {
    expect(IT_REPORT_CHAPTERS.map((c) => c.number)).toEqual([1, 2, 3, 4, 5, null]);
    expect(new Set(IT_REPORT_CHAPTERS.map((c) => c.id)).size).toBe(IT_REPORT_CHAPTERS.length);
    for (const c of IT_REPORT_CHAPTERS) expect(c.guidance.length).toBeGreaterThan(40);
    expect(IT_REPORT_CHAPTERS.map((c) => c.title)).toEqual([
      "Introduction and objectives of the training",
      "Description of the organisation",
      "Training activities and experience",
      "Challenges encountered and skills gained",
      "Summary, conclusion and recommendations",
      "References",
    ]);
    expect(IT_REPORT_CHAPTERS.at(-1)!.guidance).toContain(NO_REFERENCES_PLACEHOLDER);
  });

  it("formats chapter headings for splitting", () => {
    expect(chapterHeading(IT_REPORT_CHAPTERS[2])).toBe("## Chapter 3: Training activities and experience");
    expect(chapterHeading(IT_REPORT_CHAPTERS[5])).toBe("## References");
  });
});

describe("splitting and replacing chapters", () => {
  it("splits at chapter and References headings, keeping subheadings inside their chapter", () => {
    const { preamble, chapters } = splitChapters(REPORT);
    expect(preamble).toBe("");
    expect(chapters.map((c) => [c.id, c.number, c.title])).toEqual([
      ["chapter-1", 1, "Introduction and objectives of the training"],
      ["chapter-2", 2, "Description of the organisation"],
      ["chapter-3", 3, "Training activities and experience"],
      ["references", null, "References"],
    ]);
    expect(chapters[1].body).toContain("### Units");
    expect(chapters[1].body).toContain("[Organisational structure]");
    expect(joinChapters(splitChapters(REPORT))).toBe(REPORT);
  });

  it("accepts loose heading punctuation and CRLF line endings", () => {
    const { chapters } = splitChapters("## Chapter 4 – Challenges\r\n\r\nText.\r\n## CHAPTER 5. Summary\r\n\r\nMore.");
    expect(chapters.map((c) => [c.id, c.title])).toEqual([
      ["chapter-4", "Challenges"],
      ["chapter-5", "Summary"],
    ]);
  });

  it("returns no chapters for text without chapter headings", () => {
    expect(splitChapters("Plain text.").chapters).toEqual([]);
  });

  it("replaces one chapter in place and leaves the others untouched", () => {
    const next = replaceChapter(REPORT, "chapter-2", "## Chapter 2: Description of the organisation\n\nRewritten body [F1:c0].");
    expect(next).not.toBeNull();
    const chapters = splitChapters(next!).chapters;
    expect(chapters[1].body).toBe("Rewritten body [F1:c0].");
    expect(chapters[0].text).toBe(splitChapters(REPORT).chapters[0].text);
    expect(chapters[2].text).toBe(splitChapters(REPORT).chapters[2].text);
    expect(chapters).toHaveLength(4);
    expect(replaceChapter(REPORT, "chapter-9", "x")).toBeNull();
  });

  it("restores the original heading and drops extra headings from a rewritten chapter", () => {
    const original = findChapter(REPORT, "chapter-3")!;
    expect(normaliseRewrittenChapter(original, "New text only.")).toBe(`${original.heading}\n\nNew text only.`);
    expect(normaliseRewrittenChapter(original, "## Chapter 3: Something else\n\nBetter text.\n\n## Chapter 4: Extra\n\nNo.")).toBe(
      `${original.heading}\n\nBetter text.`,
    );
  });

  it("offers only numbered chapters for rewriting", () => {
    expect(rewritableChapters(REPORT).map((c) => c.id)).toEqual(["chapter-1", "chapter-2", "chapter-3"]);
  });
});

describe("citation check for IT reports", () => {
  const empty = buildContext({ papers: [], files: [], chunks: [], maxTokens: 10_000 });
  const withFile = buildContext({
    papers: [paper({ id: "a" })],
    files: [{ id: "f1", name: "Logbook week 1.jpg", kind: "image" }],
    chunks: [chunk({ paperId: fileSourceKey("f1"), index: 0, page: null, pageEnd: null, source: "upload" }), chunk({ paperId: "a", index: 1 })],
    maxTokens: 10_000,
  });

  it("does not require citations or regenerate, but flags a report that is mostly uncited claims", () => {
    const report = validateCitations(REPORT.replace(" [F1:c0]", ""), empty, validationOptionsFor("it-report"));
    expect(report.totalRefs).toBe(0);
    expect(report.shouldRegenerate).toBe(false);
    expect(report.ok).toBe(false);
  });

  it("passes a report with no citations when few of its sentences are claims", () => {
    const text = "During the attachment I worked with the network team at the head office every day. I installed and configured the new office switches and wrote the weekly activity logs for my supervisor.";
    expect(validateCitations(`${text} [F1:c0]`, withFile, validationOptionsFor("it-report")).ok).toBe(true);
  });

  it("the default options would flag the same report", () => {
    const report = validateCitations(REPORT.replace(" [F1:c0]", ""), empty, validationOptionsFor("lit-review"));
    expect(report.ok).toBe(false);
  });

  it("still validates every marker that is present", () => {
    expect(validateCitations(REPORT, withFile, validationOptionsFor("it-report"))).toMatchObject({ invalidRefs: 0, citedFileIds: ["f1"] });
    const bad = validateCitations(REPORT.replace("[F1:c0]", "[F4:c9]"), withFile, validationOptionsFor("it-report"));
    expect(bad.ok).toBe(false);
    expect(bad.invalidRefs).toBe(1);
  });

  it("keeps Q&A and other tasks on their usual settings", () => {
    expect(validationOptionsFor("qa")).toEqual({ requireCitations: false });
    expect(validationOptionsFor("background")).toEqual({});
  });
});
