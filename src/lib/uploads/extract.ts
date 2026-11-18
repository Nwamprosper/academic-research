/**
 * Text extraction from uploaded files (server-side). Office files and text are handled here without
 * any external service; PDFs reuse the paper pipeline (`unpdf` + cleaning); images go to the
 * `image-read` task in `image.ts`.
 */
import { cleanPages } from "@/lib/rag/clean";
import { cleanText } from "@/lib/rag/clean-text";
import type { ExtractedPage } from "@/lib/rag/types";
import { decodeText, loadZip } from "./magic";

/** Extracted text with optional page (or slide) structure. */
export type ExtractedFile = {
  text: string;
  /** Pages or slides with their numbers, when the format has them (PDF, PPTX). */
  pages: ExtractedPage[] | null;
  pageCount: number | null;
};

/** Hard cap on stored text per file (characters). */
export const MAX_EXTRACTED_CHARS = 2_000_000;
/** Spreadsheet rows read per sheet. */
export const MAX_SHEET_ROWS = 2_000;
export const MAX_SHEET_COLUMNS = 60;

export class ExtractionError extends Error {
  constructor(
    readonly code: "encrypted" | "corrupt" | "no_text",
    message: string,
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

function cap(raw: string): string {
  const text = cleanText(raw);
  return text.length > MAX_EXTRACTED_CHARS ? text.slice(0, MAX_EXTRACTED_CHARS) : text;
}

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return XML_ENTITIES[entity.toLowerCase()] ?? "";
  });
}

/** Text of one slide: each `<a:p>` paragraph on its own line, runs (`<a:t>`) joined. */
export function slideText(xml: string): string {
  const paragraphs = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? [];
  return paragraphs
    .map((p) =>
      [...p.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
        .map((m) => decodeXmlEntities(m[1]))
        .join(""),
    )
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export async function extractPptx(bytes: Uint8Array): Promise<ExtractedFile> {
  const zip = await loadZip(bytes);
  if (!zip) throw new ExtractionError("corrupt", "Not a readable PPTX archive");
  const slides = Object.keys(zip.files)
    .map((name) => ({ name, number: Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1]) }))
    .filter((s) => Number.isFinite(s.number) && s.number > 0)
    .sort((a, b) => a.number - b.number);
  const pages: ExtractedPage[] = [];
  for (const [i, slide] of slides.entries()) {
    const text = cleanText(slideText(await zip.file(slide.name)!.async("string")));
    if (text) pages.push({ page: i + 1, text });
  }
  return { text: cap(pages.map((p) => `Slide ${p.page}\n${p.text}`).join("\n\n")), pages, pageCount: slides.length };
}

export async function extractDocx(bytes: Uint8Array): Promise<ExtractedFile> {
  const mammoth = (await import("mammoth")).default;
  try {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    const text = result.value.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { text: cap(text), pages: null, pageCount: null };
  } catch {
    throw new ExtractionError("corrupt", "DOCX could not be read");
  }
}

type CellLike = unknown;

/** Display text of an ExcelJS cell value (formulas give their cached result, never the formula). */
export function cellText(value: CellLike): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) return (v.richText as { text?: string }[]).map((r) => r.text ?? "").join("");
    if ("result" in v) return cellText(v.result);
    if (typeof v.text === "string") return v.text;
    if ("error" in v && typeof v.error === "string") return v.error;
  }
  return "";
}

function csvCell(text: string): string {
  const clean = text.replace(/\r?\n/g, " ").trim();
  return /[",]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean;
}

export async function extractXlsx(bytes: Uint8Array): Promise<ExtractedFile> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  } catch {
    throw new ExtractionError("corrupt", "XLSX could not be read");
  }
  const sections: string[] = [];
  workbook.eachSheet((sheet) => {
    const lines: string[] = [];
    let truncated = false;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (lines.length >= MAX_SHEET_ROWS) {
        truncated = true;
        return;
      }
      const values = Array.isArray(row.values) ? row.values.slice(1, MAX_SHEET_COLUMNS + 1) : [];
      const cells = values.map((v) => csvCell(cellText(v)));
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.some(Boolean)) lines.push(cells.join(","));
    });
    if (!lines.length) return;
    sections.push(
      [`Sheet: ${sheet.name}`, ...lines, ...(truncated ? [`(Only the first ${MAX_SHEET_ROWS.toLocaleString("en-GB")} rows are included.)`] : [])].join(
        "\n",
      ),
    );
  });
  return { text: cap(sections.join("\n\n")), pages: null, pageCount: null };
}

export function extractPlainText(bytes: Uint8Array): ExtractedFile {
  const text = decodeText(bytes);
  if (text == null) throw new ExtractionError("corrupt", "Text is not valid UTF-8");
  return { text: cap(text.replace(/\r\n?/g, "\n").trim()), pages: null, pageCount: null };
}

/** Opens a PDF only to count pages; reports password-protected and damaged files. */
export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const { getDocumentProxy } = await import("unpdf");
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      return pdf.numPages;
    } finally {
      await pdf.loadingTask.destroy().catch(() => {});
    }
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    if (name === "PasswordException") throw new ExtractionError("encrypted", "PDF is password protected");
    throw new ExtractionError("corrupt", "PDF could not be opened");
  }
}

export async function extractPdf(bytes: Uint8Array): Promise<ExtractedFile> {
  const { extractPdfPages } = await import("@/lib/rag/extract");
  let extracted;
  try {
    extracted = await extractPdfPages(new Uint8Array(bytes));
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    if (name === "PasswordException") throw new ExtractionError("encrypted", "PDF is password protected");
    throw new ExtractionError("corrupt", "PDF could not be read");
  }
  const cleaned = cleanPages(extracted.pages);
  const pages = cleaned.pages.filter((p) => p.text.trim());
  return { text: cap(pages.map((p) => p.text).join("\n\n")), pages, pageCount: extracted.pageCount };
}

/**
 * Title and author from a PDF's own information dictionary, and the text of its first page exactly as printed
 * (before header and footer lines are cleaned away: a journal banner or a DOI sits there). Never throws.
 */
export async function readPdfInfo(bytes: Uint8Array): Promise<{ title: string | null; author: string | null; firstPage: string }> {
  try {
    const { getDocumentProxy, getMeta } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      const { info } = await getMeta(pdf);
      const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
      const record = (info ?? {}) as Record<string, unknown>;
      let firstPage = "";
      try {
        const content = await (await pdf.getPage(1)).getTextContent();
        for (const item of content.items) {
          if (!("str" in item)) continue;
          firstPage += item.str + (item.hasEOL ? "\n" : " ");
        }
      } catch {
        firstPage = "";
      }
      return { title: text(record.Title), author: text(record.Author), firstPage };
    } finally {
      await pdf.loadingTask.destroy().catch(() => {});
    }
  } catch {
    return { title: null, author: null, firstPage: "" };
  }
}
