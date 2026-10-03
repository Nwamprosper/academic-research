import "server-only";
import PptxGenJS from "pptxgenjs";
import type { Deck, Slide } from "./schema";

/** Light-theme app tokens (`--accent`, `--ink`, `--muted`, `--line` in globals.css), without "#". */
const ACCENT = "4F46E5";
const INK = "15151C";
const MUTED = "696975";
const LINE = "ECECF0";
const FONT = "Calibri";

/** 16:9 wide layout: 13.33 × 7.5 inches. */
const W = 13.333;
const H = 7.5;
const MARGIN = 0.7;

function accentBar(slide: PptxGenJS.Slide, pptx: PptxGenJS) {
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: H, fill: { color: ACCENT }, line: { color: ACCENT } });
}

function footer(slide: PptxGenJS.Slide, deckTitle: string, index: number, total: number) {
  slide.addText(deckTitle, { x: MARGIN, y: H - 0.55, w: W - 2.6, h: 0.35, fontFace: FONT, fontSize: 11, color: MUTED });
  slide.addText(`${index} / ${total}`, { x: W - 1.9, y: H - 0.55, w: 1.2, h: 0.35, fontFace: FONT, fontSize: 11, color: MUTED, align: "right" });
}

function titleSlide(pptx: PptxGenJS, slide: PptxGenJS.Slide, s: Slide) {
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.35, fill: { color: ACCENT }, line: { color: ACCENT } });
  slide.addText(s.title, { x: MARGIN, y: 2.0, w: W - 2 * MARGIN, h: 1.6, fontFace: FONT, fontSize: 40, bold: true, color: INK, valign: "bottom", fit: "shrink" });
  if (s.subtitle) {
    slide.addText(s.subtitle, { x: MARGIN, y: 3.7, w: W - 2 * MARGIN, h: 0.8, fontFace: FONT, fontSize: 22, color: MUTED, valign: "top", fit: "shrink" });
  }
  slide.addShape(pptx.ShapeType.line, { x: MARGIN, y: 4.75, w: 3, h: 0, line: { color: ACCENT, width: 2 } });
  slide.addText(s.bullets.join("\n"), { x: MARGIN, y: 5.0, w: W - 2 * MARGIN, h: 1.2, fontFace: FONT, fontSize: 20, color: INK, valign: "top" });
}

function closingSlide(pptx: PptxGenJS, slide: PptxGenJS.Slide, s: Slide) {
  accentBar(slide, pptx);
  slide.addText(s.title, { x: MARGIN, y: 2.6, w: W - 2 * MARGIN, h: 1.2, fontFace: FONT, fontSize: 44, bold: true, color: INK, align: "center" });
  if (s.subtitle) slide.addText(s.subtitle, { x: MARGIN, y: 3.8, w: W - 2 * MARGIN, h: 0.7, fontFace: FONT, fontSize: 24, color: MUTED, align: "center" });
}

function contentSlide(pptx: PptxGenJS, slide: PptxGenJS.Slide, s: Slide) {
  accentBar(slide, pptx);
  slide.addText(s.title, { x: MARGIN, y: 0.45, w: W - 2 * MARGIN, h: 1.0, fontFace: FONT, fontSize: 32, bold: true, color: INK, valign: "middle", fit: "shrink" });
  slide.addShape(pptx.ShapeType.line, { x: MARGIN, y: 1.5, w: W - 2 * MARGIN, h: 0, line: { color: LINE, width: 1 } });
  slide.addText(
    s.bullets.map((text) => ({ text, options: { bullet: { indent: 24 }, paraSpaceAfter: 10, breakLine: true } })),
    { x: MARGIN, y: 1.75, w: W - 2 * MARGIN, h: H - 2.6, fontFace: FONT, fontSize: s.kind === "source" ? 18 : 22, color: INK, valign: "top", fit: "shrink" },
  );
}

/** Builds the .pptx for a stored deck: clean academic template, 16:9, white background, indigo accent, speaker notes. */
export async function buildPptx(deck: Deck, meta: { author?: string } = {}): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  if (meta.author) pptx.author = meta.author;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  const total = deck.slides.length;
  deck.slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    if (s.kind === "title") titleSlide(pptx, slide, s);
    else if (s.kind === "closing") closingSlide(pptx, slide, s);
    else contentSlide(pptx, slide, s);
    if (s.kind !== "title") footer(slide, deck.title, i + 1, total);
    if (s.notes) slide.addNotes(s.notes);
  });

  const out = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(out) ? out : Buffer.from(out as ArrayBuffer);
}
