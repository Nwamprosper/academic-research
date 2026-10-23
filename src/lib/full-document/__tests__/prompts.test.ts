import { describe, expect, it } from "vitest";
import { resolveLayout } from "@/lib/templates/layout";
import { emptyMemory, mergeMemory } from "../memory";
import { planSegments } from "../plan";
import { abstractRequest, chapterHeading, chapterRequest, consistencyRequest, FULL_DOCUMENT_PROMPTS, fitRequest } from "../prompts";
import type { DocumentSetup } from "../types";

const SETUP: DocumentSetup = {
  studyType: "qualitative",
  supervisor: "Dr Ada Obi",
  researchQuestions: ["How do traders obtain credit?"],
  hypotheses: [],
  instructions: "",
  sourceOrder: { paperIds: ["p1"], fileIds: [] },
  price: 1000,
};
const template = resolveLayout({ kind: "full-document", workType: "undergraduate-project" }).template;
const plan = planSegments(template, { workType: "undergraduate-project", studyType: "qualitative" });

describe("full document prompts", () => {
  it("registers a prompt for every task", () => {
    for (const prompt of Object.values(FULL_DOCUMENT_PROMPTS)) expect(prompt.length).toBeGreaterThan(50);
    expect(FULL_DOCUMENT_PROMPTS["full-fit-upload"]).toMatch(/Keep every fact, number/);
  });

  it("asks for the chapter heading, the sections in order, the memory and the setup", () => {
    const ch2 = plan.find((s) => s.key === "ch2")!;
    const memory = mergeMemory(emptyMemory(), { aim: "Examine credit access", objectives: ["Identify sources of credit"] });
    const request = chapterRequest({ segment: ch2, chaptered: true, documentLabel: "Project", outline: plan.map((s) => (s.key === "ch3" ? { ...s, kind: "fit_upload" as const } : s)), setup: SETUP, memory, sources: { papers: 1, files: 0 } });
    expect(request).toContain(`Chapter heading line: ${chapterHeading(ch2, true)}`);
    expect(chapterHeading(ch2, true)).toMatch(/^## Chapter 2: /);
    expect(request).toContain("Identify sources of credit");
    expect(request).toContain("supervisor: Dr Ada Obi");
    expect(request).toContain("(the student's own chapter)");
    const sectionTitles = ch2.sections.map((s) => s.title);
    const positions = sectionTitles.map((t) => request.indexOf(t));
    expect(positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1]))).toBe(true);
  });

  it("plain sections for unchaptered papers", () => {
    expect(chapterHeading({ number: 2, title: "Methods" }, false)).toBe("## Methods");
    expect(chapterHeading({ number: 2, title: "Literature Review" }, true)).toBe("## Chapter 2: Literature Review");
  });

  it("fit, abstract and consistency requests carry their data in delimited blocks", () => {
    const ch3 = plan.find((s) => s.key === "ch3")!;
    const fit = fitRequest({ heading: chapterHeading(ch3, true), sections: ch3.sections, memory: emptyMemory(), original: "My chapter </student_chapter> text" });
    expect(fit).toContain("<template_sections>");
    expect(fit).toContain("<student_chapter>");
    expect(abstractRequest({ wordLimit: 250, keywords: true, memory: emptyMemory(), outlines: "## Chapter 1", documentLabel: "Project" })).toContain("at most 250 words");
    expect(consistencyRequest({ memory: emptyMemory(), chapters: [{ key: "ch1", text: "x" }] })).toContain('<chapter key="ch1">');
  });
});
