/**
 * Page numbers for an exported PDF. Chromium cannot restart its page counter within one print pass, so
 * the export prints the preliminary pages and the body as two PDFs; this joins them and stamps the
 * numbers itself: lower-roman on the preliminary pages (the title page counts but shows none), then
 * Arabic restarting at 1 where the body begins. PDF page labels are set to match, so viewers show
 * "i, ii, … 1, 2" too. Pure (no browser).
 */
import { degrees, PDFDocument, PDFName, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { PageNumberPosition } from "@/lib/templates/schema";

export type PaginateOptions = {
  /** "none": preliminary pages carry no printed number (they still count). */
  frontNumbers: "lower-roman" | "none";
  position: PageNumberPosition;
  /** The first preliminary page is a title page (numbered i, number not printed). */
  titlePage: boolean;
  marginsCm: { top: number; right: number; bottom: number; left: number };
  sizePt: number;
  sans: boolean;
  headerText?: string | null;
  footerText?: string | null;
  /** Light diagonal text across every page (Free plan exports). */
  watermark?: string | null;
  /** Export reference ("Ref K7Q2MZP-9F3C1A2B"), printed very small at the foot of every page and kept in the keywords. */
  trace?: string | null;
};

const ROMAN: [number, string][] = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
  [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

export function toRoman(n: number): string {
  let rest = Math.max(1, Math.floor(n));
  let out = "";
  for (const [value, numeral] of ROMAN) {
    while (rest >= value) {
      out += numeral;
      rest -= value;
    }
  }
  return out;
}

const PT_PER_CM = 72 / 2.54;

/** Standard PDF fonts only cover Latin-1; anything else is reduced to plain ASCII. */
function winAnsi(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .trim();
}

function stamp(page: PDFPage, text: string, font: PDFFont, size: number, position: PageNumberPosition, margins: PaginateOptions["marginsCm"]) {
  const { width, height } = page.getSize();
  const textWidth = font.widthOfTextAtSize(text, size);
  const [vertical, horizontal] = position.split("-") as ["top" | "bottom", "center" | "right"];
  const x = horizontal === "right" ? width - margins.right * PT_PER_CM - textWidth : (width - textWidth) / 2;
  const band = (vertical === "top" ? margins.top : margins.bottom) * PT_PER_CM;
  const y = vertical === "top" ? height - band / 2 - size / 3 : band / 2 - size / 3;
  page.drawText(text, { x, y, size, font });
}

/** Standard fonts encode WinAnsi, which has the en and em dashes; other characters are reduced to ASCII. */
function winAnsiWithDashes(text: string): string {
  return text
    .split(/([\u2013\u2014])/)
    .map((part) => (part === "\u2013" || part === "\u2014" ? part : winAnsi(part)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Centred along the page diagonal, light grey and mostly transparent so the text beneath stays readable. */
function drawWatermark(page: PDFPage, text: string, font: PDFFont) {
  const { width, height } = page.getSize();
  const angle = Math.atan2(height, width);
  const size = Math.min(40, (Math.hypot(width, height) * 0.6) / Math.max(1, font.widthOfTextAtSize(text, 1)));
  const textWidth = font.widthOfTextAtSize(text, size);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const lift = size * 0.35;
  page.drawText(text, {
    x: width / 2 - (textWidth / 2) * cos + lift * sin,
    y: height / 2 - (textWidth / 2) * sin - lift * cos,
    size,
    font,
    color: rgb(0.55, 0.55, 0.55),
    opacity: 0.14,
    rotate: degrees((angle * 180) / Math.PI),
  });
}

/**
 * Joins the preliminary part (or null) and the body, stamps page numbers and sets page labels. Without a
 * preliminary part the body is numbered 1, 2, 3 from its first page; with `restart: false` numbering is
 * Arabic and continuous from the first page.
 */
export async function paginate(front: Uint8Array | null, body: Uint8Array, options: PaginateOptions, restart = true): Promise<Uint8Array> {
  const doc = await PDFDocument.load(front ?? body, { updateMetadata: false });
  const frontCount = front ? doc.getPageCount() : 0;
  if (front) {
    const bodyDoc = await PDFDocument.load(body, { updateMetadata: false });
    const pages = await doc.copyPages(bodyDoc, bodyDoc.getPageIndices());
    for (const page of pages) doc.addPage(page);
  }
  const font = await doc.embedFont(options.sans ? StandardFonts.Helvetica : StandardFonts.TimesRoman);
  const size = Math.min(12, Math.max(9, options.sizePt));
  const header = options.headerText ? winAnsi(options.headerText) : "";
  const footer = options.footerText ? winAnsi(options.footerText) : "";
  const continuous = !restart || !front;

  doc.getPages().forEach((page, i) => {
    if (options.titlePage && i === 0) return;
    const inFront = !continuous && i < frontCount;
    let label: string | null;
    if (continuous) label = String(i + 1);
    else label = inFront ? (options.frontNumbers === "lower-roman" ? toRoman(i + 1) : null) : String(i - frontCount + 1);
    if (label) stamp(page, label, font, size, options.position, options.marginsCm);
    // Running header and footer text sit at the left margin, clear of the centred or right-hand number.
    const { height } = page.getSize();
    const x = options.marginsCm.left * PT_PER_CM;
    if (!inFront && header) page.drawText(header, { x, y: height - (options.marginsCm.top * PT_PER_CM) / 2 - size / 3, size: size - 2, font });
    if (!inFront && footer) page.drawText(footer, { x, y: (options.marginsCm.bottom * PT_PER_CM) / 2 - size / 3, size: size - 2, font });
  });

  const mark = options.watermark ? winAnsiWithDashes(options.watermark) : "";
  if (mark) {
    const markFont = await doc.embedFont(StandardFonts.Helvetica);
    for (const page of doc.getPages()) drawWatermark(page, mark, markFont);
  }

  const trace = options.trace ? winAnsi(options.trace) : "";
  if (trace) {
    const traceSize = 6;
    for (const page of doc.getPages()) {
      const { width } = page.getSize();
      const x = width - options.marginsCm.right * PT_PER_CM - font.widthOfTextAtSize(trace, traceSize);
      page.drawText(trace, { x, y: traceSize * 1.5, size: traceSize, font, color: rgb(0.6, 0.6, 0.6) });
    }
    doc.setKeywords([trace]);
  }

  const nums = continuous ? [0, { S: "D" }] : [0, { S: "r" }, frontCount, { S: "D" }];
  doc.catalog.set(PDFName.of("PageLabels"), doc.context.obj({ Nums: nums }));
  return doc.save({ useObjectStreams: true });
}
