import { describe, expect, it } from "vitest";
import { extractPdfPages } from "../extract";

/** Minimal two-page PDF without an xref table (PDF.js reconstructs it). */
function tinyPdf(pages: string[]): Uint8Array {
  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    `2 0 obj << /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >> endobj`,
  ];
  const fontId = 3 + pages.length * 2;
  pages.forEach((text, i) => {
    const pageId = 3 + i * 2;
    const content = `BT /F1 18 Tf 72 700 Td (${text}) Tj ET`;
    objects.push(
      `${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${pageId + 1} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >> endobj`,
      `${pageId + 1} 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`,
    );
  });
  objects.push(`${fontId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`);
  return new TextEncoder().encode(`%PDF-1.4\n${objects.join("\n")}\ntrailer << /Root 1 0 R >>\n%%EOF\n`);
}

describe("extractPdfPages", () => {
  it("extracts text per page with 1-based page numbers", async () => {
    const out = await extractPdfPages(tinyPdf(["Phonics improves decoding", "Results on page two"]));
    expect(out.pageCount).toBe(2);
    expect(out.pages.map((p) => p.page)).toEqual([1, 2]);
    expect(out.pages[0].text).toContain("Phonics improves decoding");
    expect(out.pages[1].text).toContain("Results on page two");
  });

  it("rejects bytes that are not a PDF", async () => {
    await expect(extractPdfPages(new TextEncoder().encode("<html></html>"))).rejects.toBeTruthy();
  });
});
