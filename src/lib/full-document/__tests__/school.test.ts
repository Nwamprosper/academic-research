import { describe, expect, it } from "vitest";
import { resolveLayout } from "@/lib/templates/layout";
import { structureForDocumentType } from "@/lib/templates/library";
import { applySchool, schoolFor, schoolOf } from "@/lib/templates/schools";
import { planSegments } from "../plan";
import { chapterHeading, chapterRequest, FULL_DOCUMENT_PROMPTS, fullSystemPrompt } from "../prompts";

const base = resolveLayout({ kind: "full-document", workType: "seminar-paper" }).template;
const defaultTitles = structureForDocumentType("seminar_paper")!.chapters.map((c) => c.title);
const unizik = applySchool(base, "unizik", defaultTitles);
const plan = planSegments(unizik, { workType: "seminar-paper", studyType: "quantitative" });
const chapters = plan.filter((s) => s.role === "chapter");

describe("school formats", () => {
  it("leaves the default untouched for null and unknown ids", () => {
    expect(applySchool(base, null, defaultTitles)).toBe(base);
    expect(applySchool(base, "nowhere", defaultTitles)).toBe(base);
    expect(schoolFor("nowhere")).toBeUndefined();
    expect(fullSystemPrompt("full-chapter", null)).toBe(FULL_DOCUMENT_PROMPTS["full-chapter"]);
    expect(fullSystemPrompt("full-abstract", "nowhere")).toBe(FULL_DOCUMENT_PROMPTS["full-abstract"]);
  });

  it("applies to seminar papers only", () => {
    expect(schoolOf("seminar-paper", "unizik")).toBe("unizik");
    expect(schoolOf("term-paper", "unizik")).toBeNull();
    expect(schoolOf("seminar-paper", "nowhere")).toBeNull();
    expect(schoolOf("seminar-paper", null)).toBeNull();
  });

  it("resolves Unizik to a literature review: no method or results, 30+ pages, unnumbered conclusion", () => {
    expect(chapters.map((c) => c.title)).toEqual(["Introduction", "Nature and Basic Concepts", "Types and Methods", "Factors Affecting the Topic", "Applications, Advantages and Disadvantages", "CONCLUSION"]);
    expect(chapters.some((c) => /method(?!s$)ology|results|analysis|discussion/i.test(c.title))).toBe(false);
    expect(chapters[0].sections.map((s) => s.title)).toEqual(["Concept", "History", "Principles"]);
    expect(chapters.every((c) => c.kind === "write")).toBe(true);
    expect(chapters.reduce((sum, c) => sum + (c.wordRange?.[0] ?? 0), 0)).toBeGreaterThanOrEqual(9000);
    expect(chapterHeading(chapters[1], true)).toBe("## Chapter 2: Nature and Basic Concepts");
    expect(chapterHeading(chapters[5], true)).toBe("## CONCLUSION");
  });

  it("drops the default body instructions from the Unizik chapter prompt but keeps citation rules", () => {
    const p = fullSystemPrompt("full-chapter", "unizik");
    expect(p).not.toMatch(/Hypotheses are stated|key_findings|\[Sample size\]|Methods or Results/);
    expect(p).toMatch(/Never invent|never write author names/i);
    expect(p).toMatch(/cited with their labels/);
  });

  it("builds a request for a test topic without data-study cues", () => {
    const request = chapterRequest({
      segment: chapters[0],
      chaptered: true,
      documentLabel: "seminar paper",
      outline: plan,
      setup: { studyType: "quantitative", supervisor: "", researchQuestions: [], hypotheses: [], instructions: "", sourceOrder: { paperIds: [], fileIds: [] }, price: 0 },
      memory: { aim: "", objectives: [], research_questions: [], hypotheses: [], study_type: "", variables: [], key_terms: [], method_facts: [], key_findings: [], citations_used: [] } as never,
      sources: { papers: 3, files: 0 },
    });
    expect(request).toContain("Chapter heading line: ## Chapter 1: Introduction");
    expect(request).toMatch(/### Concept \(.*at least two sources/);
    expect(request).toMatch(/### History \(.*Background/);
  });
});
