import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { ReferencePaper } from "@/lib/ai/citations";
import { OUTPUT_COPY } from "@/lib/copy";
import { EXPORT_COPY } from "@/lib/copy/export";
import type { StoredReference } from "@/lib/generation/types";
import { resolveFormat, resolveLayout } from "@/lib/templates/layout";
import { buildCover } from "../cover";
import { buildDocx } from "../docx";
import type { PrintInput } from "../html";
import { buildPrintReferences } from "../references";

const STORED: StoredReference[] = [
  {
    paperId: "p1",
    inText: "Smith and Okafor, 2021",
    text: "Smith, J.K. and Okafor, A. (2021) Microfinance in Lagos. Journal of African Economies.",
    title: "Microfinance in Lagos",
    doi: "10.1/x",
    url: "https://doi.org/10.1/x",
    basis: "abstract",
    cited: true,
  },
];

const PAPERS = new Map<string, ReferencePaper>([
  ["p1", { authors: [{ name: "John Kelechi Smith" }, { name: "Ada Okafor" }], year: 2021, title: "Microfinance in Lagos", venue: "Journal of African Economies", doi: "10.1/x", landingUrl: null }],
]);

const NOW = new Date("2026-10-03T12:00:00Z");

const PROJECT_MD = [
  "## Chapter 1: Introduction",
  "",
  "### Background to the Study",
  "",
  "Small loans shape trade in Lagos [[cite:p1]]. The model is $E = mc^2$ in short.",
  "",
  "$$",
  "y = \\beta_0 + \\beta_1 x",
  "$$",
  "",
  "Table 1.1: Loan sizes",
  "",
  "| Group | Mean |",
  "| --- | --- |",
  "| Traders | 120 |",
  "",
  "- First point",
  "- Second point",
  "",
  "## Chapter 2: Literature Review",
  "",
  "### Conceptual Review",
  "",
  "Further text.",
].join("\n");

function input(over: Partial<PrintInput> = {}): PrintInput {
  const kind = over.kind ?? "full-document";
  return {
    cover: buildCover({
      brief: null,
      project: { topic: "Microfinance and trade in Lagos", title: "Microfinance" },
      kind,
      documentType: kind === "full-document" ? "Project" : undefined,
      now: NOW,
    }),
    kind,
    markdown: PROJECT_MD,
    references: buildPrintReferences(STORED, PAPERS, "apa"),
    style: "apa",
    layout: resolveLayout({ kind, workType: "undergraduate-project", citationStyle: "apa" }),
    frontContent: { abstract: "This study examines microfinance.", keywords: ["microfinance", "Lagos"] },
    ...over,
  };
}

async function unzip(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const read = async (name: string) => (await zip.file(name)?.async("string")) ?? "";
  return { document: await read("word/document.xml"), styles: await read("word/styles.xml"), settings: await read("word/settings.xml"), zip };
}

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const textOf = (xml: string) => [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => decode(m[1])).join(" ");

describe("buildDocx", () => {
  it("writes a Word document in the project's layout", async () => {
    const bytes = await buildDocx(input());
    expect(Buffer.from(bytes.slice(0, 2)).toString()).toBe("PK");
    const { document, styles, settings } = await unzip(bytes);

    // Two sections: preliminary pages in lower-roman (title page unnumbered), the body restarting at 1 in Arabic.
    const sections = [...document.matchAll(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatch(/<w:pgNumType w:start="1" w:fmt="lowerRoman"\/>/);
    expect(sections[0]).toContain("<w:titlePg");
    expect(sections[1]).toMatch(/<w:pgNumType w:start="1" w:fmt="decimal"\/>/);
    // A4 with the Nigerian margins (left 3.81 cm = 2160 twips).
    expect(sections[1]).toMatch(/<w:pgSz w:w="11906" w:h="16838"/);
    expect(sections[1]).toMatch(/w:left="2160"/);
    expect(sections[1]).toMatch(/w:top="1440"/);

    // Body font and size, 1.5 line spacing, justified body text with a first-line indent.
    expect(styles).toContain('w:ascii="Times New Roman"');
    expect(styles).toMatch(/<w:sz w:val="24"\/>/);
    expect(styles).toMatch(/w:line="360"/);
    expect(styles).toMatch(/w:styleId="BodyText"[\s\S]*?<w:jc w:val="both"\/>/);
    expect(styles).toMatch(/w:styleId="BodyText"[\s\S]*?w:firstLine="/);
    // References with a hanging indent of 1.27 cm.
    expect(styles).toMatch(/w:styleId="Reference"[\s\S]*?w:hanging="720"/);
    // Heading styles carry the template's chapter heading (bold, upper case, centred).
    expect(styles).toMatch(/w:styleId="Heading1"[\s\S]*?<w:caps\/>/);

    const text = textOf(document);
    // Chapter openers in the template's style, numbered sections, the title page and the preliminary pages.
    expect(text).toContain("CHAPTER ONE");
    expect(text).toContain("Introduction");
    expect(text).toContain("CHAPTER TWO");
    expect(text).toMatch(/1\.1\s+Background to the Study/);
    expect(text).toMatch(/2\.1\s+Conceptual Review/);
    expect(text).toContain("Microfinance and trade in Lagos");
    for (const page of ["Declaration", "Certification", "Dedication", "Acknowledgements", "Abstract", "Table of Contents"]) expect(text).toContain(page);
    expect(text).toContain("This study examines microfinance.");
    expect(text).toContain("microfinance, Lagos");
    // A Word contents field that updates on opening.
    expect(document).toMatch(/<w:instrText[^>]*>TOC \\h \\o &quot;1-3&quot;<\/w:instrText>/);
    expect(settings).toContain("updateFields");
    // Citations as author-year text, the reference list in APA, the caption, maths kept as LaTeX, the disclosure.
    expect(text).toContain("(Smith & Okafor, 2021)");
    expect(text).toMatch(/References/i);
    expect(text).toContain("Journal of African Economies");
    expect(text).toContain("Table 1.1: Loan sizes");
    expect(text).toContain("E = mc^2");
    expect(text).toContain("y = \\beta_0 + \\beta_1 x");
    expect(document).toContain('w:ascii="Cambria Math"');
    expect(text).toContain(OUTPUT_COPY.disclosure);
    expect(text).not.toMatch(/\bAI\b/);
    // Lists use Word numbering; the table has a header row.
    expect(document).toContain("<w:numPr>");
    expect(document).toContain("<w:tblHeader");
  });

  it("follows the project's own document format", async () => {
    const layout = resolveFormat("full-document", "Letter with 1 inch margins, double spacing, Arial 11", null, { workType: "undergraduate-project", citationStyle: "apa" });
    const { document, styles } = await unzip(await buildDocx(input({ layout })));
    expect(document).toMatch(/<w:pgSz w:w="12240" w:h="15840"/);
    expect(document).toMatch(/w:left="1440"/);
    expect(styles).toMatch(/w:line="480"/);
    expect(styles).toContain('w:ascii="Arial"');
    expect(styles).toMatch(/<w:sz w:val="22"\/>/);
  });

  it("numbers continuously in one section when there are no preliminary pages", async () => {
    const qa = await unzip(
      await buildDocx(input({ kind: "qa", markdown: "Short answer [[cite:p1]].", layout: resolveLayout({ kind: "qa", citationStyle: "apa" }), frontContent: undefined })),
    );
    const sections = [...qa.document.matchAll(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)];
    expect(sections).toHaveLength(1);
    expect(sections[0][0]).toMatch(/<w:pgNumType w:start="1" w:fmt="decimal"\/>/);
    expect(qa.document).not.toContain("<w:instrText");
  });

  it("keeps Arabic numbering continuous when the template does not restart at Chapter One", async () => {
    const base = resolveLayout({ kind: "full-document", workType: "undergraduate-project", citationStyle: "apa" });
    const layout = { ...base, formatting: { ...base.formatting, numbering: { ...base.formatting.numbering, restart_page_numbers_at_chapter_one: false } } };
    const { document } = await unzip(await buildDocx(input({ layout })));
    const sections = [...document.matchAll(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
    expect(sections[0]).toMatch(/w:fmt="decimal"/);
    expect(sections[1]).not.toMatch(/w:start=/);
  });

  it("embeds uploaded figures with numbered captions, and a placeholder where the image is missing", async () => {
    const png = new Uint8Array(
      Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
    );
    const markdown = "## Chapter 3: Methodology\n\nThe area is shown in [[figref:map]].\n\n[[figure:map]]\n\n[[figure:lost]]";
    const { document, zip } = await unzip(
      await buildDocx(
        input({
          markdown,
          figures: [
            { id: "map", caption: "Map of the study area", credit: "Field survey, 2026", hasImage: true, image: { data: png, mediaType: "image/png", width: 800, height: 600 } },
            { id: "lost", caption: "Removed photograph", credit: null, hasImage: false, image: null },
          ],
        }),
      ),
    );
    const text = textOf(document);
    expect(text).toContain("The area is shown in Figure 3.1.");
    expect(text).toContain("Figure 3.1: Map of the study area. Source: Field survey, 2026.");
    expect(text).toContain("Figure 3.2: Removed photograph.");
    expect(text).toContain(EXPORT_COPY.formal.figurePlaceholder);
    expect(Object.keys(zip.files).some((name) => /^word\/media\//.test(name))).toBe(true);
  });
});
