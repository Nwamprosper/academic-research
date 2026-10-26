import { describe, expect, it } from "vitest";
import { resolveLayout } from "@/lib/templates/layout";
import { schoolFor, schoolOf } from "@/lib/templates/schools";
import { planSegments } from "../plan";
import { chapterHeading, chapterRequest, FULL_DOCUMENT_PROMPTS, fullSystemPrompt } from "../prompts";

const layoutFor = (workType: string, school: string | null, kind: "full-document" | "it-report" = "full-document") =>
  resolveLayout({ kind, workType, school });

const seminarBase = layoutFor("seminar-paper", null).template;
const unizik = layoutFor("seminar-paper", "unizik").template;
const plan = planSegments(unizik, { workType: "seminar-paper", studyType: "quantitative" });
const chapters = plan.filter((s) => s.role === "chapter");

describe("school formats", () => {
  it("leaves the default untouched for null and unknown ids", () => {
    expect(layoutFor("seminar-paper", "nowhere").template.structure).toEqual(seminarBase.structure);
    expect(layoutFor("seminar-paper", "nowhere").formatting).toEqual(layoutFor("seminar-paper", null).formatting);
    expect(schoolFor("nowhere")).toBeUndefined();
    expect(fullSystemPrompt("full-chapter", null)).toBe(FULL_DOCUMENT_PROMPTS["full-chapter"]);
    expect(fullSystemPrompt("full-abstract", "nowhere")).toBe(FULL_DOCUMENT_PROMPTS["full-abstract"]);
  });

  it("applies to the seminar paper, research project and I.T. report, and to nothing else", () => {
    expect(schoolOf("seminar-paper", "unizik")).toBe("unizik");
    expect(schoolOf("undergraduate-project", "unizik")).toBe("unizik");
    expect(schoolOf("it-report", "unizik")).toBe("unizik");
    expect(schoolOf("term-paper", "unizik")).toBeNull();
    expect(schoolOf("seminar-paper", "nowhere")).toBeNull();
    expect(schoolOf("seminar-paper", null)).toBeNull();
  });

  it("resolves the Unizik seminar to a literature review: introduction, five aspects, a conclusion", () => {
    expect(chapters.map((c) => c.title)).toEqual([
      "Introduction",
      "Types and Classification",
      "Approaches and Methods",
      "Factors Affecting the Topic",
      "Applications and Uses",
      "Challenges and Future Prospects",
      "Conclusion",
    ]);
    expect(chapters.some((c) => /method(?!s$)ology|results|analysis|discussion|chapter/i.test(c.title))).toBe(false);
    expect(chapters[0].sections).toEqual([]);
    expect(chapters.every((c) => c.kind === "write")).toBe(true);
    expect(chapters.reduce((sum, c) => sum + (c.wordRange?.[0] ?? 0), 0)).toBeGreaterThanOrEqual(9000);
    expect(chapterHeading(chapters[6], true)).toBe("## Conclusion");
    expect(chapterHeading(chapters[1], false)).toBe("## Types and Classification");
  });

  it("keeps every purpose within the template schema's limit", () => {
    for (const c of unizik.structure.body) expect((c.purpose ?? "").length).toBeLessThanOrEqual(300);
  });

  it("gives the Unizik seminar its prelims: no approval or certification page, a one-paragraph abstract", () => {
    const types = unizik.structure.front_matter.map((f) => f.type);
    expect(types).toEqual(expect.arrayContaining(["title_page", "dedication", "acknowledgement", "abstract", "table_of_contents"]));
    expect(types).not.toContain("certification");
    expect(types).not.toContain("approval_page");
    expect(types).not.toContain("declaration");
    expect(unizik.structure.front_matter.find((f) => f.type === "abstract")).toMatchObject({ abstract_word_limit: 300, abstract_keywords: false });
  });

  it("sets the Unizik page, heading and numbering rules as data", () => {
    const f = unizik.formatting;
    expect(f.page.margins_cm).toEqual({ top: 2.5, right: 2, bottom: 2, left: 2.5, binding_extra_left: 0 });
    expect(f.spacing).toMatchObject({ line_spacing: 1.5, paragraph_after_pt: 0, reference_line_spacing: 1.5 });
    expect(f.typography.first_line_indent_cm).toBe(1.25);
    expect(f.typography.headings.h1).toMatchObject({ bold: true, case: "upper", alignment: "center", page_break_before: true });
    expect(f.typography.headings.h2).toMatchObject({ bold: true, case: "upper", alignment: "left" });
    expect(f.typography.headings.h3).toMatchObject({ bold: true, case: "title", alignment: "left" });
    expect(f.typography.headings.h4).toMatchObject({ bold: false, case: "sentence" });
    expect(f.numbering).toMatchObject({ front_matter_pages: "lower-roman", page_number_position: "bottom-center", restart_page_numbers_at_chapter_one: true, fourth_level: "roman", toc_page_numbers: true });
    expect(f.citation).toMatchObject({ hanging_indent: true, hanging_indent_cm: 2, reference_list_title: "REFERENCES" });
    expect(f.tables_and_figures).toMatchObject({ table_style: "three-line", table_caption_position: "above", figure_caption_position: "below" });
  });

  it("builds the Unizik research project: five chapters then a Conclusion, no decimal numbering", () => {
    const layout = layoutFor("undergraduate-project", "unizik");
    expect(layout.template.structure.body.map((c) => c.title)).toEqual(["Introduction", "Literature Review", "Materials and Methods", "Results", "Discussion", "Conclusion"]);
    expect(layout.template.structure.body[0].sections).toEqual([]);
    expect(layout.formatting.numbering).toMatchObject({ section_style: "none", chapter_style: "CHAPTER ONE" });
    const types = layout.template.structure.front_matter.map((f) => f.type);
    expect(types.slice(0, 3)).toEqual(["title_page", "certification", "approval_page"]);
    expect(types).not.toContain("declaration");
    expect(layout.template.structure.front_matter.find((f) => f.type === "approval_page")?.sign_off).toEqual(["supervisor", "hod", "dean", "external"]);
  });

  it("keeps the I.T. report's own structure and takes only the shared format rules", () => {
    const base = layoutFor("it-report", null, "it-report");
    const layout = layoutFor("it-report", "unizik", "it-report");
    expect(layout.template.structure.body).toEqual(base.template.structure.body);
    expect(layout.formatting.title_page).toEqual(base.formatting.title_page);
    expect(layout.formatting.page.margins_cm.left).toBe(2.5);
    expect(layout.formatting.numbering.section_style).toBe("none");
  });

  it("drops the default body instructions from the Unizik chapter prompt but keeps citation rules", () => {
    const p = fullSystemPrompt("full-chapter", "unizik");
    expect(p).not.toMatch(/Hypotheses are stated|key_findings|\[Sample size\]|Methods or Results/);
    expect(p).toMatch(/Never invent|never write author names/i);
    expect(p).toMatch(/cited with their labels/);
  });

  it("builds a request for a test topic without data-study cues", () => {
    const request = chapterRequest({
      segment: chapters[1],
      chaptered: false,
      documentLabel: "seminar paper",
      outline: plan,
      setup: { studyType: "quantitative", supervisor: "", researchQuestions: [], hypotheses: [], instructions: "", sourceOrder: { paperIds: [], fileIds: [] }, price: 0 },
      memory: { aim: "", objectives: [], research_questions: [], hypotheses: [], study_type: "", variables: [], key_terms: [], method_facts: [], key_findings: [], citations_used: [] } as never,
      sources: { papers: 3, files: 0 },
    });
    expect(request).toContain("Types and Classification");
    expect(request).not.toMatch(/Chapter \d/);
  });
});
