import "server-only";
import { cleanText } from "./clean-text";
import type { ExtractedPage } from "./types";

export type ExtractedPdf = { pageCount: number; pages: ExtractedPage[] };

/** Per-page text via unpdf (serverless build of PDF.js). Loaded lazily to keep it off cold paths. */
export async function extractPdfPages(bytes: Uint8Array): Promise<ExtractedPdf> {
  const { getDocumentProxy, extractText } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    return { pageCount: totalPages, pages: text.map((pageText, i) => ({ page: i + 1, text: cleanText(pageText) })) };
  } finally {
    await pdf.loadingTask.destroy().catch(() => {});
  }
}
