import { describe, expect, it } from "vitest";
import type { ReferencePaper } from "@/lib/ai/citations";
import { relabelReferences } from "@/lib/citations/relabel";
import { UNIZIK_SPEC } from "@/lib/citations/render";
import { emptyBrief } from "@/lib/brief/schema";
import { runChecks } from "@/lib/format/check";
import type { StoredReference } from "@/lib/generation/types";
import { resolveLayout } from "@/lib/templates/layout";
import { buildCover } from "../cover";
import { buildPrintDocument, printSettings, type PrintInput } from "../html";
import { buildPrintReferences } from "../references";

const entry = (paperId: string, title: string): StoredReference => ({ paperId, inText: "x", text: "x", title, doi: null, url: null, basis: "pdf", cited: true });
const STORED = [entry("p1", "Phonics and reading"), entry("p2", "Spelling and reading"), entry("p3", "Reading in schools")];

const paper = (id: string, title: string, names: string[], year: number, extra: Partial<ReferencePaper> = {}) => ({
  id,
  title,
  authors: names.map((name) => ({ name })),
  year,
  venue: "Journal of Early Literacy",
  doi: null,
  landingUrl: null,
  ...extra,
});
const PAPERS = new Map([
  ["p1", paper("p1", "phonics and reading", ["Chidi Odibo", "Ada Eze", "Tunde Bello"], 2023, { volume: "12", issue: "3", pages: "45-60", doi: "10.1000/jel.1" })],
  ["p2", paper("p2", "spelling and reading", ["Chidi Odibo", "Ada Eze"], 2023)],
  ["p3", paper("p3", "reading in schools", ["World Health Organization"], 2004, { corporateAuthor: true, sourceType: "report", venue: null, publisher: "WHO Press" })],
]);

const brief = {
  ...emptyBrief(),
  title_or_topic: "Reading interventions in primary schools",
  student_name: "Okeke, Ngozi Adaeze",
  matric_number: "2021/123456",
  supervisor: "Dr A. Eze",
  faculty: "Faculty of Education",
  department: "Department of Early Childhood Education",
  course_code: "ECE 301",
  course_title: "Seminar in Early Reading",
  end_date: "June 2026",
};

const MARKDOWN = [
  "## Introduction",
  "",
  "Reading matters [[cite:p1@-]]. [[cite:p2@-|~n]] showed gains [[cite:p3@-]].",
  "",
  "## Types and Classification",
  "",
  "### Basic types",
  "",
  "#### First kind",
  "",
  "##### Fine detail",
  "",
  "Text of the detail.",
  "",
  "As {{table:types}} shows, there are two kinds.",
  "",
  "{{table:types}} Types of intervention",
  "",
  "| Kind | Size |",
  "|---|---|",
  "| A | 1 |",
  "",
  "## Conclusion",
  "",
  "The topic matters.",
].join("\n");

function document(school: string | null) {
  const layout = resolveLayout({ kind: "full-document", workType: "seminar-paper", school, citationStyle: school ? "unizik" : "harvard" });
  const style = school ? ("unizik" as const) : ("harvard" as const);
  const stored = school ? relabelReferences(STORED, PAPERS as never, UNIZIK_SPEC) : STORED;
  const input: PrintInput = {
    cover: buildCover({ brief, project: { topic: "x", title: "x" }, kind: "full-document", now: new Date("2026-06-10T12:00:00Z") }),
    kind: "full-document",
    markdown: MARKDOWN,
    references: buildPrintReferences(stored, PAPERS, style),
    style,
    layout,
  };
  return { layout, ...buildPrintDocument(input) };
}

describe("a Unizik seminar paper, exported", () => {
  const { layout, html, print } = document("unizik");

  it("sets the page: A4 margins, bottom-centre numbers restarting after the preliminary pages, a paged contents", () => {
    expect(print.marginsCm).toEqual({ top: 2.5, right: 2, bottom: 2, left: 2.5 });
    expect(print.size).toBe("A4");
    expect(print).toMatchObject({ restart: true, tocPages: true });
    expect(print.paginate).toMatchObject({ position: "bottom-center", frontNumbers: "lower-roman", titlePage: true });
  });

  it("prints the Unizik title page in capitals with the student's own details", () => {
    const title = html.slice(html.indexOf('class="title-page"'), html.indexOf("</section>", html.indexOf('class="title-page"')));
    for (const text of ["NNAMDI AZIKIWE UNIVERSITY, AWKA.", "Faculty of Education", "Department of Early Childhood Education", "COURSE CODE: ", "ECE 301", "COURSE TITLE: ", "Seminar in Early Reading", "TOPIC: ", "Reading interventions in primary schools", ">BY<", "Okeke, Ngozi Adaeze", "REGISTRATION NUMBER: ", "2021/123456", "SUPERVISOR: ", "Dr A. Eze", "June 2026"]) {
      expect(title, text).toContain(text);
    }
    expect(title.indexOf("NNAMDI")).toBeLessThan(title.indexOf("COURSE CODE"));
    expect(title.indexOf("TOPIC")).toBeLessThan(title.indexOf(">BY<"));
  });

  it("numbers the sections 1., 2., the sub-sections 2.1, 2.1.1 and the next level (i), with the conclusion numbered and no chapters", () => {
    expect(html).toMatch(/<h2[^>]*><span class="hnum">1\.<\/span> Introduction/);
    expect(html).toMatch(/<h2[^>]*><span class="hnum">2\.<\/span> Types and Classification/);
    expect(html).toContain('<span class="hnum">2.1</span> Basic types');
    expect(html).toContain('<span class="hnum">2.1.1</span> First Kind');
    expect(html).toContain('<span class="hnum">(i)</span> Fine detail');
    expect(html).toMatch(/<span class="hnum">3\.<\/span> Conclusion/);
    const main = html.slice(html.indexOf("<main>"), html.indexOf("</main>"));
    expect(main.toLowerCase()).not.toContain("chapter");
  });

  it("lists sections, sub-sections and sub-sub-sections in the contents with page cells filled from the printed pages", () => {
    const toc = html.match(/<nav[^>]*class="toc front toc-paged"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(toc).toContain("toc-paged");
    expect(toc).toContain('data-toc-for="front-title_page"');
    expect(toc).toContain("First Kind");
    expect((toc.match(/<span class="toc-page"><\/span>/g) ?? []).length).toBeGreaterThan(8);
    expect(html).toContain('data-toc-id="front-abstract"');
    expect(html).toContain('id="refs"');
  });

  it("styles headings, tables and references as the format asks", () => {
    expect(html).toMatch(/main h1:not\(\.doc-title\), main h2:not\(\.chapter\) \{[^}]*font-weight: 700[^}]*text-transform: uppercase[^}]*text-align: center/);
    expect(html).toMatch(/main h3 \{[^}]*text-transform: uppercase[^}]*text-align: left/);
    expect(html).toMatch(/main h4 \{[^}]*text-transform: capitalize/);
    expect(html).toMatch(/main h5, main h6 \{[^}]*font-weight: 400[^}]*text-transform: none/);
    expect(html).toContain("main h2:not(.chapter) { break-before: page");
    expect(html).toContain("padding-left: 2cm; text-indent: -2cm;");
    expect(html).toContain("th, td { border: 0; }");
    expect(html).toContain("main table { break-before: page");
    expect(html).toContain("caption { text-align: left; }");
    expect(html).toContain("text-indent: 1.25cm");
    expect(layout.formatting.spacing.paragraph_after_pt).toBe(0);
  });

  it("numbers the table by code, captions it above and mentions it in the text", () => {
    expect(html).toContain("Table 1: Types of intervention.");
    expect(html).toContain("As Table 1 shows");
    expect(html).not.toContain("{{table");
  });

  it("cites and lists the sources in the Unizik style: and, et al in italics, corporate name once in full, narrative form", () => {
    expect(html).toContain("(Odibo <em>et al.</em>, 2023)");
    expect(html).toContain("Odibo and Eze (2023)");
    expect(html).toContain("(World Health Organization (WHO), 2004)");
    const refs = html.slice(html.indexOf('<section class="references"'));
    expect(refs).toContain("Odibo, C., Eze, A. and Bello, T. (2023). Phonics and Reading.");
    expect(refs).toContain("12(3): 45–60. https://doi.org/10.1000/jel.1");
    expect(refs.indexOf("Odibo, C., Eze, A. and Bello")).toBeLessThan(refs.indexOf("World Health Organization"));
  });

  it("passes the format checker", () => {
    const items = runChecks({ body: MARKDOWN.replace(/\[\[cite:(p\d)@-(\|~n)?\]\]/g, "[[cite:$1@-]]"), listedKeys: ["p1", "p2", "p3"], rules: { sectionOrder: ["introduction", "conclusion"] } });
    expect(items.filter((i) => !i.ok).map((i) => i.id)).toEqual([]);
  });
});

describe("the default seminar paper is unaffected by the Unizik additions", () => {
  const { html, print } = document(null);

  it("keeps the default margins, numbering and plain contents", () => {
    expect(print.marginsCm.left).toBeGreaterThan(3);
    expect(print.tocPages).toBe(false);
    expect(html).not.toContain("data-toc-");
    expect(html).not.toContain('toc front toc-paged');
    expect(html).not.toContain("th, td { border: 0; }");
  });

  it("prints the printSettings of the same layout", () => {
    expect(printSettings(resolveLayout({ kind: "full-document", workType: "seminar-paper" })).tocPages).toBe(false);
  });
});

function projectDocument(kind: "full-document" | "it-report", workType: string, markdown: string) {
  const layout = resolveLayout({ kind, workType, school: "unizik", citationStyle: "unizik" });
  const input: PrintInput = {
    cover: buildCover({ brief: { ...brief, programme: "Early Childhood Education" }, project: { topic: "x", title: "x" }, kind, now: new Date("2026-06-10T12:00:00Z") }),
    kind,
    markdown,
    references: buildPrintReferences(relabelReferences(STORED, PAPERS as never, UNIZIK_SPEC), PAPERS, "unizik"),
    style: "unizik",
    layout,
  };
  return buildPrintDocument(input).html;
}

describe("a Unizik research project, exported", () => {
  const html = projectDocument(
    "full-document",
    "undergraduate-project",
    ["## Chapter 1: Introduction", "", "Text [[cite:p1@-]].", "", "## Chapter 2: Literature Review", "", "### Reading", "", "#### Phonics", "", "More [[cite:p2@-]].", "", "## Conclusion", "", "Done."].join("\n"),
  );

  it("opens chapters in CHAPTER ONE style, leaves sub-headings unnumbered and the Conclusion outside the chapters", () => {
    expect(html).toContain("CHAPTER ONE");
    expect(html).toContain("CHAPTER TWO");
    expect(html).not.toMatch(/<h3[^>]*><span class="hnum">/);
    expect(html).not.toMatch(/CHAPTER (THREE|SIX)/);
  });

  it("prints the certification and approval pages with the student's details and the four signatures", () => {
    expect(html).toContain("I certify that this research project titled");
    expect(html).toContain("Okeke, Ngozi Adaeze");
    expect(html).toContain("Head of Department");
    expect(html).toContain("Dean of Faculty");
    expect(html).toContain("External Examiner");
    expect(html.indexOf("Certification")).toBeLessThan(html.indexOf("Approval"));
  });

  it("prints the project title page statement", () => {
    expect(html).toContain("A RESEARCH PROJECT SUBMITTED TO THE DEPARTMENT OF Early Childhood Education, FACULTY OF Education, IN PARTIAL FULFILLMENT OF THE REQUIREMENTS FOR THE AWARD OF BACHELOR OF SCIENCE DEGREE (BSc.) IN Early Childhood Education");
  });
});

describe("a Unizik I.T. report, exported", () => {
  const base = projectDocument("it-report", "it-report", "## Chapter 1: Introduction and objectives of the training\n\nText.\n");

  it("keeps its own pages and takes the Unizik format", () => {
    expect(base).toContain("CHAPTER ONE");
    expect(base).toContain("padding-left: 2cm; text-indent: -2cm;");
    expect(base).not.toContain("NNAMDI AZIKIWE UNIVERSITY, AWKA.");
  });
});

describe("the Unizik layout in Word", () => {
  it("builds a document from the same layout without error", async () => {
    const { buildDocx } = await import("../docx");
    const layout = resolveLayout({ kind: "full-document", workType: "seminar-paper", school: "unizik", citationStyle: "unizik" });
    const input: PrintInput = {
      cover: buildCover({ brief, project: { topic: "x", title: "x" }, kind: "full-document", now: new Date("2026-06-10T12:00:00Z") }),
      kind: "full-document",
      markdown: MARKDOWN,
      references: buildPrintReferences(relabelReferences(STORED, PAPERS as never, UNIZIK_SPEC), PAPERS, "unizik"),
      style: "unizik",
      layout,
    };
    const bytes = await buildDocx(input);
    expect(bytes.byteLength).toBeGreaterThan(5_000);
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe("PK");
  });
});
