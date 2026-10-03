import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OutputDocument } from "@/components/output-document";
import { OUTPUT_COPY } from "@/lib/copy";
import { completeMathPrefix, normaliseMathDelimiters, prepareMarkdown } from "../markdown";
import { toPlainText } from "../plain";
import type { StoredReference } from "../types";

const refs: StoredReference[] = [
  {
    paperId: "pa",
    inText: "Smith, 2021",
    text: "Smith, J. (2021) Study pa. Journal.",
    title: "Study pa",
    doi: "10.1000/a",
    url: "https://doi.org/10.1000/a",
    basis: "pdf",
    cited: true,
  },
  {
    paperId: "pb",
    inText: "Okafor and Eze, 2019",
    text: "Okafor, C. and Eze, A. (2019) Study pb. Journal.",
    title: "Study pb",
    doi: null,
    url: null,
    basis: "abstract",
    cited: true,
  },
];

const SAMPLE = [
  "## Effect sizes",
  "",
  "[[paper:pa]]",
  "",
  "The pooled effect was $d = 0.42$ with $p < 0.05$ [[cite:pa@4|pb@-]].",
  "",
  "$$",
  "\\begin{aligned}",
  "\\bar{x} &= \\frac{1}{n}\\sum_{i=1}^{n} x_i \\\\",
  "&= \\frac{12 + 18}{2} = 15",
  "\\end{aligned} \\tag{1}",
  "$$",
  "",
  "$$f(x) = \\begin{cases} 1 & x \\geq 0 \\\\ 0 & x < 0 \\end{cases}$$",
  "",
  "| Group | $n$ | Mean | Source |",
  "| --- | ---: | ---: | --- |",
  "| Control | 120 | $12.4$ | [[cite:pa@4|!1]] |",
  "| Treatment | 118 | $15.1$ | [[cite:pb@-]] |",
].join("\n");

function render(markdown: string, live = false) {
  return renderToStaticMarkup(createElement(OutputDocument, { markdown, references: refs, live }));
}

describe("markdown with math", () => {
  const html = render(SAMPLE);

  it("renders inline and display math with KaTeX, including aligned, cases and tags", () => {
    expect(html).toContain('class="katex"');
    expect(html).toContain('class="katex-display"');
    expect(html).toContain("<math");
    expect(html).toContain('<annotation encoding="application/x-tex">d = 0.42</annotation>');
    expect(html).toMatch(/class="tag"/);
    expect(html).toContain("\\begin{cases}");
    expect(html.match(/class="katex-display"/g)).toHaveLength(2);
    expect(html).not.toContain("katex-error");
    expect(html).not.toContain("$$");
  });

  it("renders GFM tables with math and citations inside cells", () => {
    expect(html).toContain("<table");
    expect(html).toMatch(/<th[^>]*>Group<\/th>/);
    expect(html).toContain('style="text-align:right"');
    const table = html.slice(html.indexOf("<table"));
    expect(table.match(/<tr>/g)).toHaveLength(3);
    expect(table).toContain('href="#ref-pa"');
    expect(table).toContain("Okafor and Eze, 2019");
  });

  it("keeps citation links and the unsupported flag alongside math", () => {
    expect(html).toMatch(/<a href="#ref-pa"[^>]*>Smith, 2021<\/a>/);
    expect(html).not.toMatch(/p\. 4/);
    expect(html).toMatch(/<a href="#ref-pb"[^>]*>Okafor and Eze, 2019<\/a>/);
    expect(html).toContain("[unsupported citation]");
    expect(html).not.toContain("[[cite:");
    expect(html).not.toContain("\uE000");
  });

  it("renders the paper label as the source badge and headings as h2", () => {
    expect(html).toMatch(/<h2[^>]*>Effect sizes<\/h2>/);
    expect(html).toContain(OUTPUT_COPY.fullText);
    expect(html).not.toContain("[[paper:");
  });

  it("does not render raw HTML from generated text", () => {
    const out = render('Text <script>alert("x")</script> and <img src=x onerror=alert(1)>.');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
  });
});

describe("streaming", () => {
  it("holds back an unfinished equation until its closing delimiter arrives", () => {
    expect(completeMathPrefix("Mean is $\\bar{x} = ")).toBe("Mean is ");
    expect(completeMathPrefix("Text\n\n$$\n\\begin{aligned} a &= b")).toBe("Text\n\n");
    expect(completeMathPrefix("Done $x$ and $$y$$.")).toBe("Done $x$ and $$y$$.");
    expect(completeMathPrefix("Costs \\$5 so far")).toBe("Costs \\$5 so far");
  });

  it("shows live markers as placeholders and renders completed math", () => {
    const out = render("The mean was $\\mu = 4$ [P1:c0 p.4]. Next $\\sigma", true);
    expect(out).toContain('class="katex"');
    expect(out).toContain(OUTPUT_COPY.liveCitation);
    expect(out).not.toContain("\\sigma");
  });

  it("converts bracket delimiters but leaves row spacing alone", () => {
    expect(normaliseMathDelimiters("so \\(x^2\\) and \\[y = 1\\]")).toBe("so $x^2$ and \n$$\ny = 1\n$$\n");
    expect(normaliseMathDelimiters("$$\na \\\\[4pt] b\n$$")).toBe("$$\na \\\\[4pt] b\n$$");
    expect(normaliseMathDelimiters("$$x = 1$$")).toBe("\n$$\nx = 1\n$$\n");
    expect(prepareMarkdown("| a | [[cite:pa@1|pb@-]] |").text).not.toContain("|pb");
  });
});

describe("clipboard text", () => {
  it("keeps the LaTeX source and appends the disclosure", () => {
    const plain = toPlainText(SAMPLE, refs, OUTPUT_COPY.referencesHeading, OUTPUT_COPY.disclosure);
    expect(plain).toContain("$d = 0.42$");
    expect(plain).toContain("\\begin{aligned}");
    expect(plain).toContain("(Smith, 2021; Okafor and Eze, 2019)");
    expect(plain.endsWith(OUTPUT_COPY.disclosure)).toBe(true);
  });
});
