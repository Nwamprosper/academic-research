import "server-only";
import { createHash } from "node:crypto";
import type { DeckImage } from "@/lib/presentation/layout-types";
import { blocksFromHtml, blocksFromPlainText, numberBlocks, promoteHeadings, type BlockDraft, type SourceBlock } from "@/lib/presentation/source-doc";
import { ExtractionError, extractPdf } from "./extract";
import { extractPdfAssets } from "./pdf-assets";

/** The uploaded document as blocks and images, with what was left out and why (for the generation note). */
export type SourceDoc = {
  blocks: SourceBlock[];
  images: DeckImage[];
  skippedImages: { reason: string; name?: string }[];
  /** Where the structure came from: real headings (docx), guessed from text (pdf, plain). */
  origin: "docx" | "pdf" | "text";
  pageCount: number | null;
};

export const MAX_DECK_IMAGES = 40;
const MIN_EDGE = 48;
const MAX_EDGE = 2000;
const KEEP_BYTES = 2_000_000;

/**
 * Prepares one embedded image for a slide: PNG and JPEG are kept (resized only when very large), other
 * raster types are converted to PNG, vector and unreadable images are reported as skipped.
 */
export async function prepareDeckImage(bytes: Uint8Array, contentType: string, id: string): Promise<{ image: DeckImage } | { skipped: string }> {
  const type = contentType.toLowerCase();
  if (/svg|emf|wmf|x-emf|x-wmf/.test(type)) return { skipped: "vector image format that PowerPoint slides cannot embed here" };
  try {
    const sharp = (await import("sharp")).default;
    const base = sharp(Buffer.from(bytes), { failOn: "none" });
    const meta = await base.metadata();
    if (!meta.width || !meta.height) return { skipped: "unreadable image" };
    if (meta.width < MIN_EDGE && meta.height < MIN_EDGE) return { skipped: "too small to be a figure (icon or spacer)" };
    const native = (type === "image/png" || type === "image/jpeg" || type === "image/jpg") && bytes.byteLength <= KEEP_BYTES && Math.max(meta.width, meta.height) <= MAX_EDGE;
    if (native) return { image: { id, data: bytes, mediaType: type === "image/png" ? "image/png" : "image/jpeg", width: meta.width, height: meta.height } };
    const jpeg = type === "image/jpeg" || type === "image/jpg";
    const pipeline = sharp(Buffer.from(bytes), { failOn: "none" }).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true });
    const out = await (jpeg ? pipeline.jpeg({ quality: 85 }) : pipeline.png()).toBuffer({ resolveWithObject: true });
    return { image: { id, data: new Uint8Array(out.data), mediaType: jpeg ? "image/jpeg" : "image/png", width: out.info.width, height: out.info.height } };
  } catch {
    return { skipped: "unreadable image" };
  }
}

/** Headings, paragraphs, lists, tables and every embedded image of a .docx, in document order. */
export async function extractDocxStructure(bytes: Uint8Array): Promise<SourceDoc> {
  const mammoth = (await import("mammoth")).default;
  const found = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const seen = new Map<string, string>();
  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes) },
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          const data = new Uint8Array(await image.read());
          const hash = createHash("sha256").update(data).digest("hex");
          let id = seen.get(hash);
          if (!id) {
            id = `img${seen.size + 1}`;
            seen.set(hash, id);
            found.set(id, { bytes: data, contentType: image.contentType });
          }
          return { src: `img:${id}`, alt: (image as { altText?: string }).altText ?? "" };
        }),
      },
    );
    html = result.value;
  } catch {
    throw new ExtractionError("corrupt", "DOCX could not be read");
  }

  const images: DeckImage[] = [];
  const skippedImages: SourceDoc["skippedImages"] = [];
  const kept = new Set<string>();
  for (const [id, raw] of found) {
    if (images.length >= MAX_DECK_IMAGES) {
      skippedImages.push({ reason: `more than ${MAX_DECK_IMAGES} images; the rest were left out`, name: id });
      continue;
    }
    const prepared = await prepareDeckImage(raw.bytes, raw.contentType, id);
    if ("image" in prepared) {
      images.push(prepared.image);
      kept.add(id);
    } else skippedImages.push({ reason: prepared.skipped, name: id });
  }

  // Blocks that point at an image that was skipped are dropped (a caption paragraph stays as text).
  const drafts = promoteHeadings(blocksFromHtml(html)).filter((b) => b.type !== "image" || kept.has(b.imageId));
  let blocks = numberBlocks(drafts);
  if (!blocks.some((b) => b.type === "paragraph" || b.type === "list" || b.type === "table")) {
    // Nothing structured came out: fall back to the raw text so a plain document still works.
    const raw = await mammoth.extractRawText({ buffer: Buffer.from(bytes) }).catch(() => null);
    blocks = numberBlocks([...blocksFromPlainText(raw?.value ?? ""), ...drafts.filter((b) => b.type === "image")]);
  }
  if (!blocks.length) throw new ExtractionError("no_text", "DOCX has no text");
  return { blocks, images, skippedImages, origin: "docx", pageCount: null };
}

/** Text, captioned figures and detected tables of a PDF. Structure is guessed from the text; images need captions. */
export async function extractPdfStructure(bytes: Uint8Array): Promise<SourceDoc> {
  const [file, assets] = await Promise.all([extractPdf(bytes), extractPdfAssets(bytes)]);
  const images: DeckImage[] = [];
  const skippedImages: SourceDoc["skippedImages"] = [];
  const byPage = new Map<number, BlockDraft[]>();
  const add = (page: number, draft: BlockDraft) => byPage.set(page, [...(byPage.get(page) ?? []), draft]);
  for (const im of assets.images) {
    const prepared = await prepareDeckImage(im.png, "image/png", `img${images.length + 1}`);
    if ("image" in prepared) {
      images.push({ ...prepared.image, caption: im.caption });
      add(im.page, { type: "image", imageId: prepared.image.id, caption: im.caption });
    } else skippedImages.push({ reason: prepared.skipped, name: im.caption });
  }
  for (const t of assets.tables) add(t.page, { type: "table", header: t.rows[0], rows: t.rows.slice(1), caption: t.caption });
  const pages = file.pages ?? [{ page: 1, text: file.text }];
  const drafts = pages.flatMap((p) => [...blocksFromPlainText(p.text), ...(byPage.get(p.page) ?? [])]);
  const blocks = numberBlocks(drafts);
  if (!blocks.length) throw new ExtractionError("no_text", "PDF has no text");
  return { blocks, images, skippedImages, origin: "pdf", pageCount: file.pageCount };
}
