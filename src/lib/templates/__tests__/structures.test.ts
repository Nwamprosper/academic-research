import { describe, expect, it } from "vitest";
import type { WorkType } from "@/lib/work-types";
import { baseTemplateId, DOCUMENT_TYPE_BY_WORK_TYPE, WORK_STRUCTURES, type WorkStructure } from "../library";
import { resolveLayout } from "../layout";

const entries = Object.entries(WORK_STRUCTURES) as [WorkType, WorkStructure][];
const titles = (workType: WorkType, country?: string) => resolveLayout({ kind: "full-document", workType, country }).template.structure.body.map((c) => c.title);
const frontTypes = (workType: WorkType, country?: string) => {
  const layout = resolveLayout({ kind: "full-document", workType, country });
  return [...(layout.titlePage ? ["title_page"] : []), ...layout.front.map((f) => f.type)];
};

describe("work-type structures are data, and the resolved template follows them", () => {
  it.each(entries)("%s: body headings match the structure, in order", (workType, structure) => {
    expect(titles(workType)).toEqual(structure.chapters.map((c) => c.title));
    expect(structure.chapters.map((c) => c.number)).toEqual(structure.chapters.map((_, i) => i + 1));
  });

  it.each(entries)("%s: preliminary pages and back matter match the structure", (workType, structure) => {
    expect(frontTypes(workType)).toEqual(structure.preliminaries);
    const back = resolveLayout({ kind: "full-document", workType }).template.structure.back_matter.map((b) => b.type);
    expect(back).toEqual(structure.back.map((b) => b.toLowerCase()));
  });

  it("seminar paper is exactly Introduction, Literature Review, Materials and Method, Conclusion and Recommendations", () => {
    expect(titles("seminar-paper")).toEqual(["Introduction", "Literature Review", "Materials and Method", "Conclusion and Recommendations"]);
    expect(titles("seminar-paper")).not.toContain("Discussion");
    expect(titles("seminar-paper").join(" ")).not.toMatch(/Proposed Methodology/i);
    const seminar = WORK_STRUCTURES["seminar-paper"]!;
    expect(seminar.chapters.map((c) => c.kind)).toEqual(["generated", "generated", "planned-method", "conclusion"]);
    expect(seminar.chapters[1].minSources).toBe(3);
    expect(seminar.back).toEqual(["References"]);
  });

  it("seminar paper keeps the thesis preliminary pages, including declaration and certification", () => {
    const thesis = frontTypes("phd-thesis");
    const seminar = frontTypes("seminar-paper");
    for (const type of ["title_page", "declaration", "certification", "dedication", "acknowledgement", "abstract", "table_of_contents"]) {
      expect(thesis).toContain(type);
      expect(seminar).toContain(type);
    }
  });

  it("proposals have Introduction, Literature Review and a planned Materials and Method, with no results", () => {
    for (const type of ["research-proposal", "grant-proposal"] as const) {
      expect(titles(type)).toEqual(["Introduction", "Literature Review", "Materials and Method"]);
      expect(titles(type).join(" ")).not.toMatch(/result|finding/i);
      expect(WORK_STRUCTURES[type]!.chapters[2].kind).toBe("planned-method");
    }
  });

  it("term paper is Introduction, Literature Review, Discussion, Conclusion", () => {
    expect(titles("term-paper")).toEqual(["Introduction", "Literature Review", "Discussion", "Conclusion"]);
  });

  it("journal and conference papers carry no declaration or certification", () => {
    for (const type of ["journal-article", "conference-paper"] as const) {
      expect(frontTypes(type)).not.toContain("declaration");
      expect(frontTypes(type)).not.toContain("certification");
    }
  });

  it("every work type with a document type resolves, and long documents keep their five chapters", () => {
    expect(DOCUMENT_TYPE_BY_WORK_TYPE["seminar-paper"]).toBe("seminar_paper");
    expect(titles("undergraduate-project")).toHaveLength(5);
    expect(titles("phd-thesis")).toHaveLength(6);
  });

  it("the country layer follows the brief: Nigeria or none keeps the Nigerian layer, others do not", () => {
    expect(baseTemplateId("project")).toBe("ng.project");
    expect(baseTemplateId("project", "Nigeria")).toBe("ng.project");
    expect(baseTemplateId("project", "Ghana")).toBe("general_academic.project");
    expect(frontTypes("undergraduate-project")).toContain("declaration");
    expect(frontTypes("undergraduate-project", "Ghana")).not.toContain("declaration");
  });
});
