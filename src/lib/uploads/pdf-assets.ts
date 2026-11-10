/**
 * Figures and tables inside an uploaded PDF, with their original captions. Images are read from the PDF
 * itself and kept only when a caption on the same page can be paired with them without guessing; tables are
 * rebuilt from the text positions under a "Table N" caption and kept only when every row has the same number
 * of cells. A caption is never written here: what the document says is what is stored.
 */

export type PdfTable = { page: number; caption: string; rows: string[][] };
export type PdfImage = { page: number; caption: string; png: Uint8Array; width: number; height: number };
export type PdfAssets = { images: PdfImage[]; tables: PdfTable[] };

export type TextItem = { str: string; x: number; y: number; width: number; fontSize: number };

export const MAX_IMAGES_PER_FILE = 8;
export const MAX_TABLES_PER_FILE = 6;
const MAX_PAGES_SCANNED = 80;
const MIN_IMAGE_WIDTH = 200;
const MIN_IMAGE_HEIGHT = 120;

const FIGURE_CAPTION_RE = /^\s*(?:Figure|Fig\.?)\s*(\d+[A-Za-z]?)\s*[.:|–—-]\s*(\S.*)$/i;
const TABLE_CAPTION_RE = /^\s*Table\s*(\d+[A-Za-z]?)\s*[.:|–—-]?\s*(\S.*)$/i;
const NEW_BLOCK_RE = /^\s*(?:Figure|Fig\.?|Table)\s*\d+|^\s*(?:Source|Note|Notes)\s*:/i;

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** Figure captions on a page of text, with the lines that continue them (a caption wraps over a few lines). */
export function figureCaptions(pageText: string): string[] {
  const lines = pageText.split("\n").map((l) => l.trim());
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = FIGURE_CAPTION_RE.exec(lines[i]);
    if (!m) continue;
    let caption = tidy(m[2]);
    let j = i + 1;
    // A wrapped line is long and the next line is not a new block; stop at a blank line or a short last line.
    while (j < lines.length && lines[j] && !NEW_BLOCK_RE.test(lines[j]) && lines[j - 1].length > 45 && caption.length < 400 && j - i <= 4) {
      caption = `${caption} ${tidy(lines[j])}`;
      j++;
    }
    out.push(caption.replace(/\s+([.,;:])/g, "$1"));
  }
  return out;
}

type Line = { y: number; items: TextItem[] };

function linesOf(items: TextItem[]): Line[] {
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= Math.max(2, item.fontSize * 0.3)) last.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines.map((l) => ({ ...l, items: l.items.sort((a, b) => a.x - b.x) }));
}

/** Cells of a line: neighbouring text pieces closer than about one character join into one cell. */
function cellsOf(line: Line): string[] {
  const cells: string[] = [];
  let prevEnd = -Infinity;
  for (const item of line.items) {
    const gap = item.x - prevEnd;
    if (cells.length && gap < item.fontSize * 0.9) cells[cells.length - 1] = tidy(`${cells[cells.length - 1]} ${item.str}`);
    else cells.push(tidy(item.str));
    prevEnd = item.x + item.width;
  }
  return cells;
}

const lineText = (l: Line) => tidy(l.items.map((i) => i.str).join(" "));

/** Tables on one page, rebuilt from text positions. A table that does not read cleanly is left out. */
export function tablesOnPage(page: number, items: TextItem[]): PdfTable[] {
  const lines = linesOf(items);
  const spacing = (() => {
    const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
    return gaps.length ? gaps[Math.floor(gaps.length / 2)] : 12;
  })();
  const tables: PdfTable[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = TABLE_CAPTION_RE.exec(lineText(lines[i]));
    if (!m) continue;
    // Caption continues while lines are long prose; the body starts at the first line that splits into cells.
    let caption = tidy(m[2]);
    let j = i + 1;
    while (j < lines.length && cellsOf(lines[j]).length === 1 && lineText(lines[j]).length > 40 && caption.length < 300 && !NEW_BLOCK_RE.test(lineText(lines[j]))) {
      caption = `${caption} ${lineText(lines[j])}`;
      j++;
    }
    const rows: string[][] = [];
    let prevY = lines[j - 1].y;
    for (; j < lines.length; j++) {
      const text = lineText(lines[j]);
      if (NEW_BLOCK_RE.test(text) || prevY - lines[j].y > spacing * 2.2) break;
      const cells = cellsOf(lines[j]);
      if (cells.length < 2) break;
      rows.push(cells);
      prevY = lines[j].y;
    }
    const width = rows[0]?.length ?? 0;
    if (rows.length >= 3 && width >= 2 && rows.every((r) => r.length === width)) tables.push({ page, caption: caption.replace(/\s+([.,;:])/g, "$1"), rows });
  }
  return tables;
}

/** A Markdown table (header row first) with pipes in cells escaped. */
export function tableMarkdown(rows: string[][]): string {
  const cell = (s: string) => s.replace(/\|/g, "\\|");
  const [head, ...body] = rows;
  return [`| ${head.map(cell).join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...body.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");
}

/** Images and tables of a PDF with their captions. Never throws: a file that cannot be read gives nothing. */
export async function extractPdfAssets(bytes: Uint8Array): Promise<PdfAssets> {
  const result: PdfAssets = { images: [], tables: [] };
  try {
    const { getDocumentProxy, extractText, extractTextItems, extractImages } = await import("unpdf");
    const sharp = (await import("sharp")).default;
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      const { text } = await extractText(pdf, { mergePages: false });
      const { items } = await extractTextItems(pdf);
      const seen = new Set<string>();
      const pages = Math.min(pdf.numPages, MAX_PAGES_SCANNED);
      for (let page = 1; page <= pages; page++) {
        if (result.tables.length < MAX_TABLES_PER_FILE) {
          result.tables.push(...tablesOnPage(page, (items[page - 1] ?? []) as TextItem[]).slice(0, MAX_TABLES_PER_FILE - result.tables.length));
        }
        if (result.images.length >= MAX_IMAGES_PER_FILE) continue;
        const captions = figureCaptions(text[page - 1] ?? "");
        if (!captions.length) continue;
        const raw = (await extractImages(pdf, page)).filter((im) => im.width >= MIN_IMAGE_WIDTH && im.height >= MIN_IMAGE_HEIGHT && im.width / im.height < 5 && im.height / im.width < 5);
        // Pair by order only when the counts agree; otherwise no caption can be trusted for an image.
        if (!raw.length || raw.length !== captions.length) continue;
        for (const [k, im] of raw.entries()) {
          const fingerprint = `${im.width}x${im.height}:${Buffer.from(im.data.slice(0, 2048)).toString("base64")}`;
          if (seen.has(fingerprint) || result.images.length >= MAX_IMAGES_PER_FILE) continue;
          seen.add(fingerprint);
          const png = await sharp(Buffer.from(im.data.buffer, im.data.byteOffset, im.data.byteLength), { raw: { width: im.width, height: im.height, channels: im.channels } })
            .png()
            .toBuffer();
          result.images.push({ page, caption: captions[k], png: new Uint8Array(png), width: im.width, height: im.height });
        }
      }
    } finally {
      await pdf.loadingTask.destroy().catch(() => {});
    }
  } catch (error) {
    console.warn(JSON.stringify({ event: "upload.assets_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }
  return result;
}
