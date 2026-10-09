import { describe, expect, it } from "vitest";
import { formatTextHash, instructionTexts, knownFont, mentionsFormat, parseFormatText, sanitiseDiff } from "../instruction";
import { documentTypeFor, fontStack, pageMarginsCm, resolveFormat, resolveLayout, screenLayout } from "../layout";
import { cssLineHeight } from "../schema";
import { layoutSummary } from "../summary";

describe("cssLineHeight", () => {
  it("maps Word line spacing to CSS line-height as documented", () => {
    expect([1, 1.15, 1.5, 2, 3].map(cssLineHeight)).toEqual([1.15, 1.3, 1.5, 2, 3]);
    expect(cssLineHeight(1.75)).toBe(1.75);
    expect(cssLineHeight(0.5)).toBe(1.15);
    expect(cssLineHeight(9)).toBe(3);
  });
});

describe("sanitiseDiff", () => {
  it("clamps margins, font sizes and spacing to sane ranges", () => {
    const diff = sanitiseDiff({
      formatting: {
        page: { size: "a4", margins_cm: { top: 0.2, left: 9, right: "2.54" } },
        typography: { body_size_pt: 30, body_font: "times", headings: { h1: { size_pt: 50, alignment: "centre" } } },
        spacing: { line_spacing: 5 },
      },
    });
    expect(diff.formatting).toEqual({
      page: { size: "A4", margins_cm: { top: 1.27, left: 5.08, right: 2.54 } },
      typography: { body_size_pt: 14, body_font: "Times New Roman", headings: { h1: { size_pt: 20, alignment: "center" } } },
      spacing: { line_spacing: 3 },
    });
  });

  it("keeps only known fonts and known values, drops unknown keys", () => {
    expect(sanitiseDiff({ formatting: { typography: { body_font: "Comic Sans" }, colour: "red" } })).toEqual({});
    expect(knownFont("Helvetica")).toBe("Arial");
    expect(knownFont("calibri light")).toBe("Calibri");
    expect(sanitiseDiff({ formatting: { numbering: { chapter_style: "Chapter 1" } } }).formatting?.numbering?.chapter_style).toBe("CHAPTER 1");
    expect(sanitiseDiff({ formatting: { numbering: { chapter_style: "Roman" } } })).toEqual({});
  });

  it("keeps valid ops and drops malformed ones", () => {
    const diff = sanitiseDiff({ ops: [{ op: "remove", target_id: "dedication" }, { op: "explode" }, { op: "remove", target_id: "Bad Id!" }] });
    expect(diff.ops).toEqual([{ op: "remove", target_id: "dedication" }]);
  });

  it("drops a malformed group without losing the rest", () => {
    const diff = sanitiseDiff({ formatting: { spacing: { line_spacing: 2 }, title_page: { blocks: [{ field: "nonsense" }] } } });
    expect(diff.formatting).toEqual({ spacing: { line_spacing: 2 } });
  });
});

describe("parseFormatText (offline fallback)", () => {
  it("reads page, font, size, spacing, margins and pages to leave out", () => {
    const diff = parseFormatText("A4 paper, Arial 11pt, 1.5 line spacing, 2.54 cm margins, no dedication, without abstract");
    expect(diff.formatting).toMatchObject({
      page: { size: "A4", margins_cm: { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 } },
      typography: { body_font: "Arial", body_size_pt: 11 },
      spacing: { line_spacing: 1.5 },
    });
    expect(diff.ops).toEqual([
      { op: "remove", target_id: "dedication" },
      { op: "remove", target_id: "abstract" },
    ]);
  });

  it("reads 'Times 12', Harvard, single spacing, one-side margins in inches and alignment", () => {
    const diff = parseFormatText("Times 12, Harvard. Single spacing. Left margin 1.5 inches. Left aligned. Page numbers bottom right.");
    expect(diff.formatting).toMatchObject({
      typography: { body_font: "Times New Roman", body_size_pt: 12, alignment: "left" },
      spacing: { line_spacing: 1 },
      page: { margins_cm: { left: 3.81 } },
      numbering: { page_number_position: "bottom-right" },
      citation: { style: "Harvard", edition: null },
    });
  });

  it("does not take a 1.5 inch margin for 1.5 spacing", () => {
    expect(parseFormatText("1.5 inch left margin").formatting?.spacing).toBeUndefined();
  });

  it("removes every preliminary page but the title page, and adds pages the user asks for", () => {
    const none = parseFormatText("No preliminary pages.");
    expect(none.ops?.map((o) => (o.op === "remove" ? o.target_id : o.op))).not.toContain("title_page");
    expect(none.ops?.length).toBeGreaterThan(8);
    const add = parseFormatText("Include an approval page.");
    expect(add.ops).toEqual([
      { op: "add", zone: "front_matter", position: { after_id: "certification" }, value: { id: "approval_page", type: "approval_page", requirement: "required" } },
    ]);
  });

  it("reads a bibliography title", () => {
    expect(parseFormatText("Use a bibliography at the end").formatting?.citation?.reference_list_title).toBe("BIBLIOGRAPHY");
  });
});

describe("instruction texts", () => {
  it("counts a document's instructions only when they mention layout", () => {
    expect(mentionsFormat("Use 1.5 spacing for this one")).toBe(true);
    expect(mentionsFormat("Focus on rural lenders")).toBe(false);
    expect(instructionTexts("A4", "Focus on rural lenders")).toEqual(["A4"]);
    expect(instructionTexts("", "No dedication page please")).toEqual(["No dedication page please"]);
  });

  it("hashes normalised text", () => {
    expect(formatTextHash("A4,  1.5 spacing")).toBe(formatTextHash("a4, 1.5 SPACING"));
    expect(formatTextHash("A4")).not.toBe(formatTextHash("A4", "v2"));
  });
});

describe("resolveFormat / resolveLayout", () => {
  it("uses the Nigerian default when the user gave no format", () => {
    const layout = resolveFormat("full-document", "");
    expect(layout.custom).toBe(false);
    expect(layout.titlePage).toBe(true);
    expect(layout.front.map((f) => f.type)).toEqual([
      "declaration",
      "certification",
      "dedication",
      "acknowledgement",
      "abstract",
      "table_of_contents",
      "list_of_tables",
      "list_of_figures",
    ]);
    expect(pageMarginsCm(layout.formatting)).toEqual({ top: 2.54, right: 2.54, bottom: 2.54, left: 3.81 });
    expect(layoutSummary(layout.formatting)).toBe("A4 \u00b7 Times New Roman 12 \u00b7 1.5 spacing \u00b7 APA 7");
  });

  it("applies only what the user's format states", () => {
    const layout = resolveFormat("full-document", "Letter paper, Arial 11pt, double spacing, no dedication, without abstract", null, { citationStyle: "harvard" });
    expect(layout.custom).toBe(true);
    expect(layout.formatting.page.size).toBe("Letter");
    expect(layout.formatting.typography).toMatchObject({ body_font: "Arial", body_size_pt: 11, alignment: "justified" });
    expect(layout.front.map((f) => f.type)).not.toContain("dedication");
    expect(layout.front.map((f) => f.type)).not.toContain("abstract");
    expect(layoutSummary(layout.formatting)).toBe("Letter \u00b7 Arial 11 \u00b7 double spacing \u00b7 Harvard");
  });

  it("lets one document's instructions override the project format", () => {
    expect(resolveFormat("lit-review", "A4, double spacing", "Use 1.5 spacing for this one").formatting.spacing.line_spacing).toBe(1.5);
    expect(resolveFormat("lit-review", "A4, double spacing", "Focus on rural lenders").formatting.spacing.line_spacing).toBe(2);
  });

  it("prefers a cached reader diff over the offline reading", () => {
    const layout = resolveFormat("full-document", "my department's usual format", null, {
      cached: () => ({ formatting: { numbering: { chapter_style: "CHAPTER 1" } }, ops: [{ op: "remove", target_id: "declaration" }] }),
    });
    expect(layout.formatting.numbering.chapter_style).toBe("CHAPTER 1");
    expect(layout.front.map((f) => f.type)).not.toContain("declaration");
  });

  it("gives a literature review, background, summary and answer no preliminary pages, whatever the user asks", () => {
    for (const kind of ["lit-review", "background", "summary"] as const) {
      const layout = resolveFormat(kind, "include a title page, a dedication and a table of contents");
      expect([layout.titlePage, layout.front], kind).toEqual([false, []]);
    }
    const qa = resolveFormat("qa", "include a title page and a table of contents");
    expect([qa.titlePage, qa.front]).toEqual([false, []]);
  });

  it("keeps the title page when all preliminary pages are removed, and drops it when asked", () => {
    const none = resolveFormat("it-report", "No preliminary pages.");
    expect([none.titlePage, none.front]).toEqual([true, []]);
    expect(resolveFormat("lit-review", "No title page").titlePage).toBe(false);
  });

  it("maps output kinds and work types to document types", () => {
    expect(documentTypeFor("it-report", "general")).toBe("siwes_report");
    expect(documentTypeFor("lit-review", "phd-thesis")).toBe("thesis");
    expect(documentTypeFor("background", "MSc dissertation")).toBe("dissertation");
    expect(documentTypeFor("summary", null)).toBe("other");
    expect(resolveLayout({ kind: "lit-review", workType: "undergraduate-project" }).template.chain).toEqual(["general_academic.project", "ng.project"]);
  });

  it("gives the screen the same font, spacing and numbering", () => {
    const screen = screenLayout(resolveFormat("lit-review", "Calibri, single spacing"));
    expect(screen).toEqual({
      fontStack: fontStack("Calibri").stack,
      lineHeight: 1.15,
      justified: true,
      chapterStyle: "CHAPTER ONE",
      sectionStyle: "1.1.1",
      figures: { numbering: "chapter-based", position: "below", separator: ":" },
    });
    expect(fontStack("Unknown").stack).toContain("Times New Roman");
  });
});
