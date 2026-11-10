import { describe, expect, it } from "vitest";
import { IT_REPORT_CHAPTERS } from "@/lib/it-report/chapters";
import { isHigherDegree, WORK_TYPES } from "@/lib/work-types";
import { baseTemplateId, DOCUMENT_TYPE_BY_WORK_TYPE, TEMPLATE_LIBRARY, libraryTemplate } from "../library";
import { buildChain, resolveTemplate, type ResolveIssue } from "../resolve";
import { templateSchema, type Chapter } from "../schema";

const resolveType = (type: Parameters<typeof baseTemplateId>[0]) => {
  const issues: ResolveIssue[] = [];
  const t = resolveTemplate(buildChain(baseTemplateId(type), libraryTemplate), { onIssue: (i) => issues.push(i) });
  return { t, issues };
};

describe("template library", () => {
  it("holds only valid templates", () => {
    for (const template of TEMPLATE_LIBRARY.values()) {
      const parsed = templateSchema.safeParse(template);
      expect(parsed.success, `${template.template_id}: ${parsed.error?.issues[0]?.message}`).toBe(true);
    }
  });

  it("maps every work type to a document type that resolves cleanly", () => {
    for (const workType of WORK_TYPES) {
      const { t, issues } = resolveType(DOCUMENT_TYPE_BY_WORK_TYPE[workType]);
      expect(issues, workType).toEqual([]);
      expect(t.chain).toHaveLength(2);
    }
  });

  it("gives each new writing type its own structure", () => {
    expect(DOCUMENT_TYPE_BY_WORK_TYPE).toMatchObject({
      "conference-paper": "conference_paper",
      "technical-report": "technical_report",
      "case-study": "case_study",
      "capstone-project": "capstone",
      "institution-document": "other",
    });
    const titles = (type: Parameters<typeof baseTemplateId>[0]) => resolveType(type).t.structure.body.map((c) => c.title);
    expect(titles("technical_report")).toEqual(["Introduction", "Method", "Findings", "Conclusion and Recommendations"]);
    expect(titles("case_study")).toEqual(["Introduction", "The Case", "Analysis", "Lessons, Conclusion and Recommendations"]);
    for (const type of ["technical_report", "case_study"] as const) {
      for (const chapter of resolveType(type).t.structure.body) expect(chapter.word_range, `${type} ${chapter.title}`).toBeDefined();
    }
  });

  it("writes capstone chapters from the student's materials when no chapter file is given", () => {
    const uploads = resolveType("capstone").t.structure.body.filter((c) => c.upload_request);
    expect(uploads.length).toBeGreaterThan(0);
    for (const chapter of uploads) {
      expect(chapter.content_source).toBe("user_upload_or_ai");
      expect(chapter.upload_request).toMatchObject({ blocking: false, allow_skip: true });
    }
  });

  it("applies the Nigerian norm on top of the generic root", () => {
    const { t } = resolveType("project");
    const f = t.formatting;
    expect(f.page).toEqual({ size: "A4", margins_cm: { top: 2.54, right: 2.54, bottom: 2.54, left: 3.81, binding_extra_left: 0 } });
    expect(f.typography).toMatchObject({ body_font: "Times New Roman", body_size_pt: 12, alignment: "justified" });
    expect(f.typography.headings.chapter_title).toMatchObject({ bold: true, case: "upper", alignment: "center", page_break_before: true });
    expect(f.spacing.line_spacing).toBe(1.5);
    expect(f.numbering).toEqual({
      front_matter_pages: "lower-roman",
      body_pages: "arabic",
      page_number_position: "bottom-center",
      chapter_style: "CHAPTER ONE",
      section_style: "1.1.1",
      restart_page_numbers_at_chapter_one: true,
    });
    expect(f.tables_and_figures).toMatchObject({ table_caption_position: "above", figure_caption_position: "below", caption_numbering: "chapter-based", caption_label_style: "Table 4.1:" });
    expect(f.citation).toMatchObject({ style: "APA", edition: "7th", reference_list_title: "REFERENCES", hanging_indent: true, sort_order: "alphabetical" });
    expect(f.language).toBe("en-GB");
  });

  it("gives a Nigerian undergraduate project its usual pages and five chapters", () => {
    const { t } = resolveType("project");
    expect(t.structure.front_matter.map((f) => f.type)).toEqual([
      "title_page",
      "declaration",
      "certification",
      "dedication",
      "acknowledgement",
      "abstract",
      "table_of_contents",
      "list_of_tables",
      "list_of_figures",
    ]);
    expect(t.structure.front_matter.find((f) => f.type === "abstract")?.abstract_keywords).toBe(true);
    expect(t.structure.body.map((c) => c.title)).toEqual([
      "Introduction",
      "Literature Review",
      "Research Methodology",
      "Data Presentation, Analysis and Discussion",
      "Summary, Conclusion and Recommendations",
    ]);
    const ch1 = t.structure.body[0].sections;
    expect(ch1.map((s) => s.id)).toEqual([
      "ch1-background",
      "ch1-problem",
      "ch1-aim",
      "ch1-questions",
      "ch1-hypotheses",
      "ch1-significance",
      "ch1-scope",
      "ch1-limitations",
      "ch1-terms",
    ]);
    expect(ch1.find((s) => s.id === "ch1-hypotheses")?.applies_when).toEqual({ study_type: ["quantitative"] });
    expect(t.structure.back_matter.map((b) => b.type)).toEqual(["references", "appendices"]);
  });

  it("offers an optional upload for Methodology and Results in a project, dissertation and thesis, labelled when the AI writes them", () => {
    for (const type of ["project", "dissertation", "thesis"] as const) {
      const { t } = resolveType(type);
      const ch = (id: string) => t.structure.body.find((c: Chapter) => c.id === id);
      expect([ch("ch3")?.content_source, ch("ch4")?.content_source], type).toEqual(["user_upload_or_ai", "user_upload_or_ai"]);
      expect(ch("ch3")?.upload_request).toMatchObject({ blocking: false, allow_skip: true, ai_role: "restructure_to_template" });
      expect(ch("ch3")?.ai_label).toBe("Planned method, no data collected");
      expect(ch("ch4")?.ai_label).toBe("Illustrative, not your data");
      expect(ch("ch4")?.upload_request?.checks).toContain("required_sections_present");
      expect(ch("ch1")?.content_source, type).toBeUndefined();
    }
  });

  it("lets a proposal write its own planned methodology", () => {
    const { t } = resolveType("research_proposal");
    expect(t.structure.body.map((c) => c.id)).toEqual(["ch1", "ch2", "ch3"]);
    const ch3 = t.structure.body[2];
    expect(ch3.content_source).toBe("ai_generated");
    expect(ch3.upload_request).toBeUndefined();
  });

  it("needs no uploads for seminar, term, journal and general documents", () => {
    for (const type of ["seminar_paper", "essay", "journal_article", "other"] as const) {
      const { t } = resolveType(type);
      expect(t.structure.body.every((c) => !c.content_source || c.content_source === "ai_generated"), type).toBe(true);
    }
  });

  it("gives every chapter of a project, dissertation, thesis, proposal and paper a word range", () => {
    for (const type of ["project", "dissertation", "thesis", "research_proposal", "seminar_paper", "essay", "journal_article", "other"] as const) {
      const { t } = resolveType(type);
      for (const c of t.structure.body) {
        expect(c.word_range, `${type}.${c.id}`).toBeDefined();
        expect(c.word_range![0]).toBeGreaterThan(0);
        expect(c.word_range![0]).toBeLessThan(c.word_range![1]);
      }
    }
    const range = (type: "project" | "dissertation" | "thesis", id: string) => resolveType(type).t.structure.body.find((c) => c.id === id)!.word_range!;
    expect(range("project", "ch1")).toEqual([2000, 3000]);
    expect(range("project", "ch2")).toEqual([3500, 5000]);
    expect(range("project", "ch5")).toEqual([1500, 2500]);
    expect(range("dissertation", "ch1")).toEqual([3000, 4500]);
    expect(range("dissertation", "ch2")).toEqual([5250, 7500]);
    expect(range("thesis", "ch1")).toEqual([5000, 7500]);
    expect(range("thesis", "ch2")).toEqual([8750, 12500]);
    expect(range("thesis", "ch6")).toEqual([3750, 6250]);
  });

  it("adds the higher-degree sections to the Masters dissertation and the PhD thesis", () => {
    const required = (type: "project" | "dissertation" | "thesis") => {
      const { t } = resolveType(type);
      return t.structure.body.flatMap((c) => c.sections.filter((s) => s.requirement === "required").map((s) => s.title));
    };
    for (const type of ["dissertation", "thesis"] as const) {
      expect(required(type), type).toEqual(
        expect.arrayContaining(["Conceptual Framework", "Theoretical Framework", "Operational Definitions of Terms", "Contribution to Knowledge"]),
      );
    }
    expect(required("project")).not.toContain("Conceptual Framework");
    expect(required("project")).not.toContain("Contribution to Knowledge");
  });

  it("gives the PhD thesis six chapters, with Discussion apart from Results", () => {
    const { t } = resolveType("thesis");
    expect(t.structure.body.map((c) => [c.id, c.title, c.content_source ?? "ai_generated"])).toEqual([
      ["ch1", "Introduction", "ai_generated"],
      ["ch2", "Literature Review", "ai_generated"],
      ["ch3", "Research Methodology", "user_upload_or_ai"],
      ["ch4", "Data Presentation and Analysis", "user_upload_or_ai"],
      ["ch5", "Discussion of Findings", "user_upload_or_ai"],
      ["ch6", "Summary, Conclusions, Contribution to Knowledge and Recommendations", "ai_generated"],
    ]);
    expect(t.structure.body[3].sections.map((s) => s.id)).not.toContain("ch4-discussion");
    expect(resolveType("dissertation").t.structure.body).toHaveLength(5);
  });

  it("records the academic level of long documents", () => {
    expect(resolveType("project").t.scope).toMatchObject({ country: "NG", academic_level: "undergraduate" });
    expect(resolveType("dissertation").t.scope.academic_level).toBe("masters");
    expect(resolveType("thesis").t.scope.academic_level).toBe("phd");
    expect(DOCUMENT_TYPE_BY_WORK_TYPE["undergraduate-project"]).toBe("project");
    expect(DOCUMENT_TYPE_BY_WORK_TYPE["nd-project"]).toBe("project");
    expect(DOCUMENT_TYPE_BY_WORK_TYPE["masters-dissertation"]).toBe("dissertation");
    expect(DOCUMENT_TYPE_BY_WORK_TYPE["phd-thesis"]).toBe("thesis");
  });

  it("knows which work types are higher degrees", () => {
    expect(WORK_TYPES.filter(isHigherDegree)).toEqual(["masters-dissertation", "phd-thesis"]);
    expect(isHigherDegree("MSc dissertation")).toBe(true);
    expect(isHigherDegree(null)).toBe(false);
  });

  it("keeps the SIWES report chapters in step with the IT report writer", () => {
    const { t } = resolveType("siwes_report");
    const numbered = IT_REPORT_CHAPTERS.filter((c) => c.number != null);
    expect(t.structure.body.map((c) => c.title)).toEqual(numbered.map((c) => c.title));
    expect(t.structure.front_matter.map((f) => f.type)).toEqual(["title_page", "declaration", "dedication", "acknowledgement", "table_of_contents", "list_of_figures", "list_of_tables", "list_of_abbreviations"]);
    expect(t.structure.back_matter.map((b) => b.type)).toEqual(["references", "appendices"]);
    expect(t.formatting.page?.margins_cm).toMatchObject({ left: 2.5, right: 2, top: 2.5, bottom: 2 });
  });

  it("keeps the presentation template light: title page only", () => {
    const { t } = resolveType("presentation");
    expect(t.structure.front_matter.map((f) => f.type)).toEqual(["title_page"]);
  });

  it("records provenance as general convention, never as an institution's rule", () => {
    for (const template of TEMPLATE_LIBRARY.values()) {
      expect(["general_convention", "manually_curated"]).toContain(template.provenance?.evidence_level);
      expect(template.provenance?.confidence?.score).toBeLessThanOrEqual(0.7);
      expect(template.provenance?.sources?.every((s) => s.type === "manual_curation" && !s.institution)).toBe(true);
      expect(template.scope.institution_id).toBeUndefined();
    }
  });
});
