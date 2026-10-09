import { describe, expect, it } from "vitest";
import type { ReferencePaper } from "@/lib/ai/citations";
import { OUTPUT_COPY } from "@/lib/copy";
import type { StoredReference } from "@/lib/generation/types";
import { resolveFormat, resolveLayout } from "@/lib/templates/layout";
import { buildCover } from "../cover";
import { buildPrintDocument, buildPrintHtml, captionSeparator, escapeHtml, type PrintInput } from "../html";
import { buildPrintReferences } from "../references";

const STORED: StoredReference[] = [
  {
    paperId: "p1",
    inText: "Smith and Okafor, 2021",
    text: "Smith, J.K. and Okafor, A. (2021) Microfinance in Lagos. Journal of African Economies. https://doi.org/10.1/x",
    title: "Microfinance in Lagos",
    doi: "10.1/x",
    url: "https://doi.org/10.1/x",
    basis: "abstract",
    cited: true,
  },
  {
    paperId: "p2",
    inText: "Bello, 2019",
    text: "Bello, M. (2019) Uncited paper.",
    title: "Uncited paper",
    doi: null,
    url: null,
    basis: "pdf",
    cited: false,
  },
  {
    paperId: "file:f1",
    inText: "Survey results.pdf",
    text: "Unpublished document: Survey results.pdf",
    title: "Survey results.pdf",
    doi: null,
    url: null,
    basis: "upload",
    cited: true,
  },
];

const PAPERS = new Map<string, ReferencePaper>([
  [
    "p1",
    {
      authors: [{ name: "John Kelechi Smith" }, { name: "Ada Okafor" }],
      year: 2021,
      title: "Microfinance in Lagos",
      venue: "Journal of African Economies",
      doi: "10.1/x",
      landingUrl: null,
    },
  ],
  ["p2", { authors: [{ name: "Musa Bello" }], year: 2019, title: "Uncited paper", venue: null, doi: null, landingUrl: null }],
]);

const project = { topic: "Microfinance", title: "Microfinance" };
/** Preliminary pages print only for full documents and IT reports. */
const FULL = resolveLayout({ kind: "full-document" });

function input(markdown: string, over: Partial<PrintInput> = {}): PrintInput {
  const style = over.style ?? "harvard";
  return {
    cover: buildCover({ brief: null, project, kind: over.kind ?? "lit-review", now: new Date("2026-10-03T12:00:00Z") }),
    kind: "lit-review",
    markdown,
    references: buildPrintReferences(STORED, PAPERS, style),
    style,
    ...over,
  };
}

const MARKDOWN = [
  "## Introduction",
  "",
  "Access to credit matters [[cite:p1@4]]. Field notes agree [[cite:file:f1@-]].",
  "",
  "$$",
  "E = mc^2 \\tag{1}",
  "$$",
  "",
  "Inline maths $x^2$ too.",
].join("\n");

describe("buildPrintHtml", () => {
  it("renders maths with KaTeX (never raw LaTeX) and keeps equation tags", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain('class="katex-display"');
    expect(html).toContain('class="katex"');
    expect(html).toContain('class="tag"');
    expect(html).not.toContain("$$");
    // The TeX source survives only inside KaTeX's hidden MathML annotation.
    const visible = html.replace(/<annotation[\s\S]*?<\/annotation>/g, "");
    expect(visible).not.toContain("\\tag");
    expect(visible).not.toContain("mc^2");
  });

  it("writes citations as plain author-year text with no links or hover cards", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain("(Smith and Okafor, 2021)");
    expect(html).not.toContain("p. 4");
    expect(html).toContain("(Survey results.pdf)");
    expect(html).not.toContain("[[cite:");
    expect(html).not.toMatch(/<a\s/);
    expect(html).not.toContain("tooltip");
  });

  it("ends with the disclosure line exactly", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain(`<p class="disclosure">${OUTPUT_COPY.disclosure}</p></div></body>`);
  });

  it("escapes user content and drops raw HTML from the document", () => {
    const cover = buildCover({ brief: null, project: { topic: 'Credit & "trust" <b>bold</b>', title: "" }, kind: "lit-review" });
    const html = buildPrintHtml(
      input("Text <script>alert(1)</script> and <img src=x onerror=alert(1)> and [link](javascript:alert(1)).\n\n<iframe src=\"https://evil\"></iframe>", { cover }),
    );
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("Credit &amp; &quot;trust&quot; &lt;b&gt;bold&lt;/b&gt;");
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });

  it("blocks network access in the document itself", () => {
    expect(buildPrintHtml(input(MARKDOWN))).toContain("default-src 'none'");
  });

  it("lists only cited references, Harvard by default, files as unpublished documents", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain("<h2>REFERENCES</h2>");
    expect(html).toContain("Smith, J.K. and Okafor, A. (2021) Microfinance in Lagos. <em>Journal of African Economies</em>. https://doi.org/10.1/x");
    expect(html).toContain("<li>Unpublished document: Survey results.pdf</li>");
    expect(html).not.toContain("Uncited paper");
  });

  it("switches the reference list and in-text citations to APA", () => {
    const html = buildPrintHtml(input(MARKDOWN, { style: "apa" }));
    expect(html).toContain("Smith, J. K., &amp; Okafor, A. (2021). Microfinance in Lagos. <em>Journal of African Economies</em>. https://doi.org/10.1/x");
    expect(html).toContain("(Smith &#x26; Okafor, 2021)");
    expect(html).toContain("<li>Unpublished document: Survey results.pdf</li>");
  });

  it("builds the formal title page with placeholders, never invented details", () => {
    const html = buildPrintHtml(input(MARKDOWN, { layout: FULL }));
    expect(html).toContain('<section class="title-page">');
    expect(html).toContain('<span class="placeholder">[Student name]</span>');
    expect(html).toContain("<p>Reg No: <span class=\"placeholder\">[Matric number]</span></p>");
    expect(html).toContain("<p>A Literature review submitted to the</p>");
    expect(html).toContain("<p>Supervised by</p>");
    expect(html).toContain("<p>October 2026</p>");
  });

  it("adds the template's preliminary pages in order, each on its own page, with blank sign-off lines", () => {
    const html = buildPrintHtml(input(MARKDOWN, { layout: FULL }));
    const pages = ["Declaration", "Certification", "Dedication", "Acknowledgements", "Abstract", "Table of Contents"];
    const positions = pages.map((page) => html.indexOf(`<h2 class="front-title">${page}</h2>`));
    expect(positions.every((p) => p > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html).not.toContain(">Approval Page</h2>");
    expect(html).toContain("Project Supervisor");
    expect(html).toContain("Head of Department");
    expect(html).toContain("External Examiner");
    expect(html).toContain('<p class="sign-role">Student</p>');
    expect(html).toContain("Keywords:");
    // No tables or figures in this document, so no empty lists.
    expect(html).not.toContain("List of Tables");
    expect(html).not.toContain("List of Figures");
  });

  it("uses the Nigerian default: A4, Times New Roman 12 pt, 1.5 spacing, justified, wide left margin", () => {
    const doc = buildPrintDocument(input(MARKDOWN, { layout: FULL }));
    expect(doc.html).toContain("@page { size: A4; }");
    expect(doc.html).toContain("--doc-size: 12pt; --doc-leading: 1.5;");
    expect(doc.html).toContain("'Times New Roman', Tinos");
    expect(doc.html).toContain("text-align: justify; text-indent: 1.27cm;");
    expect(doc.print).toMatchObject({ size: "A4", marginsCm: { top: 2.54, right: 2.54, bottom: 2.54, left: 3.81 }, restart: true });
    expect(doc.print.paginate).toMatchObject({ frontNumbers: "lower-roman", position: "bottom-center", titlePage: true, sans: false });
    expect(doc.hasFront).toBe(true);
  });

  it("follows the user's own format instead of the default", () => {
    const layout = resolveFormat("full-document", "Letter, double spacing, Arial 11, no certification page and no declaration");
    const doc = buildPrintDocument(input(MARKDOWN, { layout }), { sansCss: "/*sans*/" });
    expect(doc.html).toContain("@page { size: Letter; }");
    expect(doc.html).toContain("--doc-size: 11pt; --doc-leading: 2;");
    expect(doc.html).toContain("/*sans*/");
    expect(doc.html).not.toContain(">Certification</h2>");
    expect(doc.html).not.toContain(">Declaration</h2>");
    expect(doc.html).toContain(">Dedication</h2>");
    expect(doc.print.paginate.sans).toBe(true);
  });

  it("wraps the preliminary part and the body separately for two-pass printing", () => {
    const html = buildPrintHtml(input(MARKDOWN, { layout: FULL }));
    expect(html).toMatch(/<body><div class="part part-front"><section class="title-page">[\s\S]*<\/div><div class="part part-body"><main>/);
    expect(html).toContain('body[data-part="front"] .part-body, body[data-part="body"] .part-front { display: none; }');
    const qa = buildPrintDocument(input("Short answer.", { kind: "qa", cover: buildCover({ brief: null, project, kind: "qa", question: "Why?", now: new Date() }) }));
    expect(qa.hasFront).toBe(false);
    expect(qa.html).not.toContain("part-front\"");
  });

  it("gives a literature review, background, summary and answer no preliminary pages, only content and References", () => {
    for (const kind of ["lit-review", "background", "summary"] as const) {
      const html = buildPrintHtml(input(MARKDOWN, { kind, cover: buildCover({ brief: null, project, kind, now: new Date() }) }));
      expect(html, kind).not.toContain('class="title-page"');
      expect(html, kind).not.toContain('class="front');
      expect(html, kind).not.toContain('part-front"');
      expect(html, kind).toContain('<section class="references">');
    }
    const qa = buildPrintHtml(
      input("Short answer.", { kind: "qa", cover: buildCover({ brief: null, project, kind: "qa", question: "Why?", now: new Date() }) }),
    );
    expect(qa).not.toContain('class="title-page"');
    expect(qa).not.toContain('class="front');
    expect(qa).toContain('<h1 class="doc-title">Why?</h1>');
  });

  it("numbers headings and lists them in the table of contents", () => {
    const html = buildPrintHtml(
      input(["## Intro", "a", "### Scope", "b", "#### Limits", "c", "## Methods", "d"].join("\n\n"), { layout: FULL }),
    );
    expect(html).toContain('<nav class="toc front"><h2 class="front-title">Table of Contents</h2>');
    expect(html).toContain('<span class="hnum">1.1</span> Scope');
    expect(html).toContain('<span class="hnum">1.1.1</span> Limits');
    expect(html).toContain('<li class="toc-l1"><span class="hnum">2</span> Methods</li>');
  });

  it("opens each chapter centred on a new page and numbers its sections by chapter", () => {
    const report = ["## Chapter 3: Training activities and experience", "Text.", "### Work in the unit", "a", "#### Routine checks", "b", "### 3.4 Visits", "c"].join(
      "\n\n",
    );
    const html = buildPrintHtml(input(report, { kind: "it-report" }));
    expect(html).toContain('<h2 id="sec-1" class="chapter"><span class="chapter-no">CHAPTER THREE</span><span class="chapter-title">Training activities and experience</span></h2>');
    expect(html).toContain('<span class="hnum">3.1</span> Work in the unit');
    expect(html).toContain('<span class="hnum">3.1.1</span> Routine checks');
    expect(html).toContain(">3.4 Visits</h3>");
    expect(html).not.toContain('class="doc-title"');
    expect(html).toContain("<p>A report on the Students Industrial Work Experience Scheme (SIWES) undertaken at</p>");
  });

  it("lists tables and figures that are in the document, with figure captions centred", () => {
    const html = buildPrintHtml(input("Table 1.1: Loan sizes\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nFigure 1.1: Loan trend", { layout: FULL }));
    expect(html).toContain('<h2 class="front-title">List of Tables</h2><ol class="caption-list"><li>Table 1.1: Loan sizes</li></ol>');
    expect(html).toContain('<h2 class="front-title">List of Figures</h2><ol class="caption-list"><li>Figure 1.1: Loan trend</li></ol>');
    expect(html).toContain('<p class="figure-caption">Figure 1.1: Loan trend</p>');
  });

  it("places uploaded figures as inline images with numbered captions in the List of Figures, and a placeholder without an image", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const markdown = "## Chapter 3: Methodology\n\nThe area is shown in [[figref:map]].\n\n[[figure:map]]\n\n[[figure:gone]]\n\n[[figure:lost]]";
    const html = buildPrintHtml(
      input(markdown, {
        layout: FULL,
        figures: [
          { id: "map", caption: "Map of the study area", credit: "Field survey, 2026", hasImage: true, image: { data: png, mediaType: "image/png", width: 800, height: 600 } },
          { id: "lost", caption: "Removed photograph", credit: null, hasImage: false, image: null },
        ],
      }),
    );
    expect(html).toContain("The area is shown in Figure 3.1.");
    expect(html).toContain(`src="data:image/png;base64,${Buffer.from(png).toString("base64")}"`);
    expect(html).toContain('<p class="figure-caption">Figure 3.1: Map of the study area. Source: Field survey, 2026.</p>');
    expect(html).toContain("<li>Figure 3.1: Map of the study area. Source: Field survey, 2026.</li>");
    expect(html).toContain("figure-placeholder");
    expect(html).toContain("Figure 3.2: Removed photograph.");
    expect(html).not.toContain("gone");
  });

  it("does not renumber chapters that are already numbered, and replaces the IT report references chapter", () => {
    const report = [
      "## Chapter 1: Introduction and objectives of the training",
      "Text citing [[cite:p1@-]].",
      "## References",
      "The writer's own list.",
    ].join("\n\n");
    const html = buildPrintHtml(input(report, { kind: "it-report" }));
    expect(html).not.toContain('class="hnum"');
    expect(html).not.toContain("The writer's own list.");
    expect(html).toContain('<section class="references">');
    const none = buildPrintHtml(
      input(report.replace("[[cite:p1@-]]", "nothing"), {
        kind: "it-report",
        references: buildPrintReferences(STORED.map((r) => ({ ...r, cited: false })), PAPERS, "harvard"),
      }),
    );
    expect(none).toContain("The writer's own list.");
    expect(none).not.toContain('<section class="references">');
  });

  it("turns a 'Table n' line before a table into its caption, with bordered cells", () => {
    const html = buildPrintHtml(input("Table 1: Loan sizes\n\n| Group | Mean |\n| --- | --- |\n| A | 5 |"));
    expect(html).toMatch(/<table><caption>Table 1: Loan sizes<\/caption>/);
    expect(html).toContain("caption { text-align: center; font-weight: 700;");
    expect(html).toContain("caption { caption-side: top; font-size: 12pt;");
    expect(html).toContain("th, td { border:");
  });

  it("writes caption labels in the template's style and puts table captions where it says", () => {
    expect([captionSeparator("Table 4.1:"), captionSeparator("Table 4.1."), captionSeparator("Table 4.1")]).toEqual([":", ".", ""]);
    const html = buildPrintHtml(input("table 2 - Loan sizes\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nFigure 3 \u2013 Trend"));
    expect(html).toContain("<caption>Table 2: Loan sizes</caption>");
    expect(html).toContain('<p class="figure-caption">Figure 3: Trend</p>');
    const below = resolveLayout({ kind: "lit-review", diffs: [{ formatting: { tables_and_figures: { table_caption_position: "below", caption_label_style: "Table 1." } } }] });
    const html2 = buildPrintHtml(input("Table 1: Sizes\n\n| A |\n| --- |\n| 1 |", { layout: below }));
    expect(html2).toContain("caption { caption-side: bottom;");
    expect(html2).toContain("<caption>Table 1. Sizes</caption>");
  });

  it("follows the chapter style and section style of the template", () => {
    const report = ["## Chapter 2: Description of the organisation", "a", "### Profile", "b", "#### History", "c"].join("\n\n");
    const one = resolveLayout({ kind: "it-report", diffs: [{ formatting: { numbering: { chapter_style: "CHAPTER 1", section_style: "1.1" } } }] });
    const html = buildPrintHtml(input(report, { kind: "it-report", layout: one }));
    expect(html).toContain('<span class="chapter-no">CHAPTER 2</span>');
    expect(html).toContain('<span class="hnum">2.1</span> Profile');
    expect(html).not.toContain("2.1.1");
    const inline = resolveLayout({ kind: "it-report", diffs: [{ formatting: { numbering: { chapter_style: "1", section_style: "none" } } }] });
    const html2 = buildPrintHtml(input(report, { kind: "it-report", layout: inline }));
    expect(html2).toContain('class="chapter chapter-inline"><span class="chapter-no">2</span>');
    expect(html2).not.toContain('class="hnum"');
    const plain = resolveLayout({ kind: "lit-review", diffs: [{ formatting: { numbering: { section_style: "none" } } }] });
    expect(buildPrintHtml(input("## Intro\n\na\n\n### Scope\n\nb", { layout: plain }))).not.toContain('class="hnum"');
  });

  it("styles headings per level from the template", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain(
      ".chapter, .doc-title, .front-title, .references > h2 { font-size: 12pt; font-weight: 700; font-style: normal; text-transform: uppercase; text-align: center; margin: 0pt 0 12pt; }",
    );
    expect(html).toContain("main h1:not(.doc-title), main h2:not(.chapter) { font-size: 12pt; font-weight: 700; font-style: normal; text-transform: uppercase; text-align: left;");
    expect(html).toContain("main > .chapter, .references { break-before: page;");
  });

  it("prints the reference list title, hanging indent and line spacing, and can follow order of appearance", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain(".references li { line-height: 1.5; padding-left: 1.27cm; text-indent: -1.27cm; }");
    const layout = resolveLayout({
      kind: "lit-review",
      diffs: [{ formatting: { citation: { reference_list_title: "BIBLIOGRAPHY", hanging_indent: false, sort_order: "order-of-appearance" }, spacing: { reference_line_spacing: 1 } } }],
    });
    const ordered = buildPrintHtml(input("First [[cite:file:f1@-]]. Then [[cite:p1@-]].", { layout }));
    expect(ordered).toContain("<h2>BIBLIOGRAPHY</h2>");
    expect(ordered).toContain(".references li { line-height: 1.15; padding-left: 0; text-indent: 0; }");
    expect(ordered.indexOf("Unpublished document: Survey results.pdf")).toBeLessThan(ordered.indexOf("Smith, J.K. and Okafor, A. (2021)"));
    const alphabetical = buildPrintHtml(input("First [[cite:file:f1@-]]. Then [[cite:p1@-]]."));
    expect(alphabetical.lastIndexOf("Unpublished document: Survey results.pdf")).toBeGreaterThan(alphabetical.lastIndexOf("Smith, J.K. and Okafor, A. (2021)"));
  });

  it("lays out the title page from the template's blocks, in order, with their styles", () => {
    const html = buildPrintHtml(input(MARKDOWN, { layout: FULL }));
    expect(html).toContain('<h1 class="tp-title" style="font-size:14pt">');
    expect(html.indexOf("<p>By</p>")).toBeLessThan(html.indexOf("Reg No:"));
    const layout = resolveLayout({
      kind: "full-document",
      diffs: [{ formatting: { title_page: { blocks: [{ field: "institution", bold: false }, { field: "title", spacing_after_pt: 36 }, { field: "session_year" }, { field: "logo" }, { field: "custom_text" }] } } }],
    });
    const custom = buildPrintHtml(input(MARKDOWN, { layout }));
    const page = custom.slice(custom.indexOf('<section class="title-page">'), custom.indexOf("</section>"));
    expect(page).toBe(
      '<section class="title-page"><div class="tp-block"><p style="font-weight:400"><span class="placeholder">[Name of institution]</span></p><h1 class="tp-title">Microfinance</h1></div><div class="tp-block"><p>2026/2027 Session</p></div>',
    );
  });

  it("removes preliminary pages through the user's structure ops and keeps the contents in step", () => {
    const layout = resolveLayout({ kind: "full-document", diffs: [{ ops: [{ op: "remove", target_id: "dedication" }, { op: "remove", target_id: "acknowledgement" }] }] });
    const html = buildPrintHtml(input(MARKDOWN, { layout }));
    expect(html).not.toContain(">Dedication</h2>");
    expect(html).not.toContain("<li class=\"toc-l1 toc-front\">Acknowledgements</li>");
    expect(html).toContain('<li class="toc-l1 toc-front">Declaration</li>');
    expect(html).toContain('<li class="toc-l1">REFERENCES</li>');
  });

  it("sets the document language", () => {
    expect(buildPrintHtml(input(MARKDOWN))).toContain('<html lang="en-GB">');
  });
});
