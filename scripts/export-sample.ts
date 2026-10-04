/**
 * Renders a long sample document to PDF with the real export pipeline and a local Chrome/Edge, then checks the
 * file. Not part of the unit tests. Usage:
 *   npx tsx --conditions=react-server scripts/export-sample.ts <output.pdf> [screenshot.png]
 */
import { writeFile } from "node:fs/promises";
import type { ReferencePaper } from "@/lib/ai/citations";
import { normaliseBrief } from "@/lib/brief/schema";
import { printAssets } from "@/lib/export/assets";
import { buildCover } from "@/lib/export/cover";
import { buildPrintDocument } from "@/lib/export/html";
import { closeBrowser, findLocalBrowser, renderPdf, type RenderTimings } from "@/lib/export/pdf";
import { buildPrintReferences } from "@/lib/export/references";
import type { StoredReference } from "@/lib/generation/types";
import { fallbackDiffs, resolveLayout } from "@/lib/templates/layout";

const [outPdf = "export-sample.pdf", outPng] = process.argv.slice(2);

const refs: StoredReference[] = [
  { paperId: "p1", inText: "Okafor and Bello, 2021", text: "", title: "", doi: "10.1000/jae.2021.7", url: null, basis: "pdf", cited: true },
  { paperId: "p2", inText: "Adeyemi et al., 2019", text: "", title: "", doi: null, url: null, basis: "abstract", cited: true },
  { paperId: "file:f1", inText: "Field survey 2025.xlsx", text: "", title: "Field survey 2025.xlsx", doi: null, url: null, basis: "upload", cited: true },
];
const papers = new Map<string, ReferencePaper>([
  [
    "p1",
    {
      authors: [{ name: "Chinedu Okafor" }, { name: "Musa Bello" }],
      year: 2021,
      title: "Microfinance and the growth of women-owned enterprises in Lagos",
      venue: "Journal of African Economies",
      doi: "10.1000/jae.2021.7",
      landingUrl: null,
    },
  ],
  [
    "p2",
    {
      authors: [{ name: "Funmilayo Adeyemi" }, { name: "Ngozi Eze" }, { name: "Tunde Ọlọwọ" }],
      year: 2019,
      title: "Interest rates, collateral and loan repayment among market traders",
      venue: "African Development Review",
      doi: null,
      landingUrl: "https://example.org/adr/2019/42",
    },
  ],
]);

const paragraph = (n: number) =>
  `Access to credit remains a central constraint for small traders in Lagos, and the selected studies describe how group lending, savings requirements and loan officer visits shape repayment behaviour [[cite:p1@${n}]]. ` +
  `Evidence from market surveys suggests that collateral substitutes such as joint liability reduce default, although the effect varies with the size of the group and the frequency of meetings [[cite:p2@-]]. ` +
  `The user's own field survey reports similar patterns among respondents in Oshodi and Balogun markets [[cite:file:f1@-]].`;

const sections = ["Introduction", "Conceptual framework", "Empirical review", "Methodological issues", "Gaps in the literature", "Summary"];
const markdown = sections
  .map((title, i) => {
    const parts = [`## ${title}`, paragraph(i + 2), paragraph(i + 3), `### Key themes in ${title.toLowerCase()}`, paragraph(i + 4)];
    if (i === 2) {
      parts.push(
        "Table 1: Average loan size and repayment rate by lender type",
        "| Lender type | Mean loan (NGN) | Repayment rate (%) | Sample |\n| --- | ---: | ---: | ---: |\n| Microfinance bank | 250,000 | 92.4 | 310 |\n| Cooperative | 120,000 | 88.1 | 145 |\n| Esusu group | 45,000 | 95.0 | 98 |",
        "The repayment rate is computed as follows:",
        "$$\nR = \\frac{\\sum_{i=1}^{n} p_i}{\\sum_{i=1}^{n} d_i} \\times 100 \\tag{1}\n$$",
        "and the effective annual rate satisfies $r_{e} = (1 + r/m)^{m} - 1$, as in equation (2):",
        "$$\n\\begin{aligned}\nr_e &= \\left(1 + \\frac{0.24}{12}\\right)^{12} - 1 \\\\\n&\\approx 0.2682\n\\end{aligned} \\tag{2}\n$$",
      );
    }
    if (i === 3) parts.push("- Small samples limit generalisation.\n- Few studies separate urban and rural traders.\n- Self-reported income may be biased.");
    return parts.join("\n\n");
  })
  .join("\n\n");

async function main() {
  const browser = findLocalBrowser();
  console.log(`browser: ${browser ?? "none found"}`);
  const brief = normaliseBrief({
    title_or_topic: "Microfinance and women-owned enterprises in Lagos markets",
    student_name: "Adaeze Okafor",
    programme: "BSc Economics",
    level: "400 level",
    department: "Economics",
    faculty: "Social Sciences",
    institution: "University of Lagos",
  });
  const cover = buildCover({ brief, project: { topic: "microfinance", title: "Microfinance" }, kind: "lit-review" });
  const style = process.env.EXPORT_STYLE === "harvard" ? "harvard" : "apa";
  // EXPORT_FORMAT: the user's own format text, read offline (e.g. "Letter, double spacing, no dedication").
  const layout = resolveLayout({ kind: "lit-review", workType: "undergraduate-project", diffs: fallbackDiffs(process.env.EXPORT_FORMAT), citationStyle: style });
  let started = Date.now();
  const { fontCss, sansCss, mathCss } = await printAssets();
  const doc = buildPrintDocument(
    { cover, kind: "lit-review", markdown, references: buildPrintReferences(refs, papers, style), style, layout },
    { assetCss: fontCss, sansCss, mathCss },
  );
  const html = doc.html;
  console.log(`style: ${style}, html: ${Math.round(html.length / 1024)} KB in ${Date.now() - started} ms`);
  let pdf: Uint8Array = new Uint8Array();
  // The first render launches the browser; the second reuses it, as later exports on a warm server do.
  for (const run of ["cold", "warm", "warm"]) {
    const timings: Partial<RenderTimings> = {};
    started = Date.now();
    pdf = await renderPdf(html, timings, doc.print);
    console.log(`${run}: ${Date.now() - started} ms ${JSON.stringify(timings)}`);
  }
  await closeBrowser();
  const text = Buffer.from(pdf).toString("latin1");
  console.log(`bytes: ${pdf.byteLength}, starts with %PDF: ${text.startsWith("%PDF")}`);
  await writeFile(outPdf, pdf);
  console.log(`saved: ${outPdf}`);
  const pages = await inspect(pdf, doc.print.marginsCm);
  if (!text.startsWith("%PDF") || pages < 2) process.exitCode = 1;

  if (outPng && browser) {
    const { default: puppeteer } = await import("puppeteer-core");
    const b = await puppeteer.launch({ executablePath: browser, headless: true });
    try {
      const page = await b.newPage();
      // A4 at 96 dpi minus the 2.5 cm margins: an approximation of the first two printed pages.
      await page.setViewport({ width: 605, height: 2 * 934, deviceScaleFactor: 1.5 });
      await page.emulateMediaType("print");
      await page.setContent(html, { waitUntil: "load" });
      await page.screenshot({ path: outPng as `${string}.png`, fullPage: false });
      console.log(`screenshot: ${outPng}`);
    } finally {
      await b.close();
    }
  }
}

/** Page labels, the stamped number on each page, page size and the leftmost text position, read back with unpdf. */
async function inspect(bytes: Uint8Array, margins: { left: number; top: number }): Promise<number> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const labels = await pdf.getPageLabels();
  console.log(`pages: ${pdf.numPages}, labels: ${JSON.stringify(labels)}`);
  const rows: string[] = [];
  let minX = Infinity;
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const [, , width, height] = page.view;
    const items = (await page.getTextContent()).items.filter((it): it is { str: string; transform: number[] } & typeof it => "str" in it && it.str.trim() !== "");
    // The stamped page number is the lowest text on the page (bottom-centre).
    const lowest = items.reduce<(typeof items)[number] | null>((low, it) => (!low || it.transform[5] < low.transform[5] ? it : low), null);
    const footer = lowest && lowest.transform[5] < 60 ? lowest.str : "-";
    for (const it of items) if (it.transform[5] > 60) minX = Math.min(minX, it.transform[4]);
    rows.push(`p${i} [${labels?.[i - 1] ?? "?"}] ${Math.round(width)}x${Math.round(height)}pt footer="${footer}"`);
  }
  console.log(rows.join("\n"));
  console.log(`leftmost text x: ${(minX / (72 / 2.54)).toFixed(2)} cm (left margin ${margins.left} cm); A4 is 595x842 pt`);
  return pdf.numPages;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
