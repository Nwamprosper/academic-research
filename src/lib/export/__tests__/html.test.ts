import { describe, expect, it } from "vitest";
import type { ReferencePaper } from "@/lib/ai/citations";
import { OUTPUT_COPY } from "@/lib/copy";
import type { StoredReference } from "@/lib/generation/types";
import { buildCover } from "../cover";
import { resolveFormat } from "../format";
import { buildPrintHtml, escapeHtml, footerTemplate, type PrintInput } from "../html";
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
    expect(html).toContain(`<p class="disclosure">${OUTPUT_COPY.disclosure}</p></body>`);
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
    expect(html).toContain("<h2>References</h2>");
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
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain('<section class="title-page">');
    expect(html).toContain('<span class="placeholder">[Student name]</span>');
    expect(html).toContain("<p>Reg No: <span class=\"placeholder\">[Matric number]</span></p>");
    expect(html).toContain("<p>A Literature review submitted to the</p>");
    expect(html).toContain("<p>Supervised by</p>");
    expect(html).toContain("<p>October 2026</p>");
  });

  it("adds the preliminary pages, each on its own page, with blank sign-off lines", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    for (const page of ["Certification", "Approval Page", "Dedication", "Acknowledgements", "Abstract", "Table of Contents"]) {
      expect(html).toContain(`<h2 class="front-title">${page}</h2>`);
    }
    expect(html).toContain("Project Supervisor");
    expect(html).toContain("Head of Department");
    expect(html).toContain("External Examiner");
    expect(html).toContain("Keywords:");
    // No tables or figures in this document, so no empty lists.
    expect(html).not.toContain("List of Tables");
    expect(html).not.toContain("List of Figures");
  });

  it("uses the standard type and spacing: Times New Roman 12 pt, double spaced, justified, US Letter", () => {
    const html = buildPrintHtml(input(MARKDOWN));
    expect(html).toContain("@page { size: Letter; }");
    expect(html).toContain("--doc-size: 12pt; --doc-leading: 2;");
    expect(html).toContain("'Times New Roman', Tinos");
    expect(html).toContain("text-align: justify; text-indent: 0.5in;");
  });

  it("follows the user's own format instead of the standard", () => {
    const format = resolveFormat("lit-review", "A4, 1.5 spacing, no certification page and no approval page");
    const html = buildPrintHtml(input(MARKDOWN, { format }));
    expect(html).toContain("@page { size: A4; }");
    expect(html).toContain("--doc-leading: 1.5;");
    expect(html).not.toContain(">Certification</h2>");
    expect(html).not.toContain(">Approval Page</h2>");
    expect(html).toContain(">Dedication</h2>");
  });

  it("gives a summary a title page but no preliminary pages, and an answer neither", () => {
    const summary = buildPrintHtml(input(MARKDOWN, { kind: "summary" }));
    expect(summary).toContain('<section class="title-page">');
    expect(summary).not.toContain('class="front');
    const qa = buildPrintHtml(
      input("Short answer.", { kind: "qa", cover: buildCover({ brief: null, project, kind: "qa", question: "Why?", now: new Date() }) }),
    );
    expect(qa).not.toContain('class="title-page"');
    expect(qa).not.toContain('class="front');
    expect(qa).toContain('<h1 class="doc-title">Why?</h1>');
  });

  it("numbers headings and lists them in the table of contents", () => {
    const html = buildPrintHtml(
      input(["## Intro", "a", "### Scope", "b", "#### Limits", "c", "## Methods", "d"].join("\n\n")),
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
    expect(html).toContain('<h2 id="sec-1" class="chapter"><span class="chapter-no">Chapter Three</span><span class="chapter-title">Training activities and experience</span></h2>');
    expect(html).toContain('<span class="hnum">3.1</span> Work in the unit');
    expect(html).toContain('<span class="hnum">3.1.1</span> Routine checks');
    expect(html).toContain(">3.4 Visits</h3>");
    expect(html).not.toContain('class="doc-title"');
    expect(html).toContain("<p>A report on the Students Industrial Work Experience Scheme (SIWES) undertaken at</p>");
  });

  it("lists tables and figures that are in the document, with figure captions centred", () => {
    const html = buildPrintHtml(input("Table 1.1: Loan sizes\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nFigure 1.1: Loan trend"));
    expect(html).toContain('<h2 class="front-title">List of Tables</h2><ol class="caption-list"><li>Table 1.1: Loan sizes</li></ol>');
    expect(html).toContain('<h2 class="front-title">List of Figures</h2><ol class="caption-list"><li>Figure 1.1: Loan trend</li></ol>');
    expect(html).toContain('<p class="figure-caption">Figure 1.1: Loan trend</p>');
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
    expect(html).toContain("caption { caption-side: top; text-align: center; font-weight: 700;");
    expect(html).toContain("th, td { border:");
  });

  it("prints 'Page X of Y' in the footer", () => {
    expect(footerTemplate()).toMatch(/Page <span class="pageNumber"><\/span> of <span class="totalPages"><\/span>/);
  });
});
