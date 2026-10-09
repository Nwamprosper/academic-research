import "server-only";
import PptxGenJS from "pptxgenjs";
import { DEFAULT_SLIDE_STYLE, type Deck, type Slide } from "./schema";
import { SLIDE_THEMES, slidePlaces, type SlidePlace, type SlideTheme } from "./theme";

/** 16:9 wide layout: 13.33 × 7.5 inches. */
const W = 13.333;
const H = 7.5;
const MARGIN = 0.7;
/** Width of the coloured panel on a Studio slide that opens a part of the talk. */
const PANEL = 3.1;

type Draw = { pptx: PptxGenJS; slide: PptxGenJS.Slide; s: Slide; theme: SlideTheme; place: SlidePlace; studio: boolean };

const box = (color: string, transparency = 0) => ({ fill: { color, transparency }, line: { color, transparency, width: 0 } });

function footer({ slide, theme }: Draw, deckTitle: string, index: number, total: number, left = MARGIN) {
  slide.addText(deckTitle, { x: left, y: H - 0.55, w: W - left - 2.4, h: 0.35, fontFace: theme.font, fontSize: 11, color: theme.muted });
  slide.addText(`${index} / ${total}`, { x: W - 1.9, y: H - 0.55, w: 1.2, h: 0.35, fontFace: theme.font, fontSize: 11, color: theme.muted, align: "right" });
}

function coverSlide({ pptx, slide, s, theme, studio }: Draw, closing: boolean) {
  slide.background = { color: theme.coverBg };
  if (studio) {
    // Overlapping circles in the part tones, partly off the slide.
    theme.tones.forEach((tone, i) => {
      const size = 3.4 - i * 0.5;
      slide.addShape(pptx.ShapeType.ellipse, { x: W - 4.4 + i * 0.75, y: -0.9 + i * 1.55, w: size, h: size, ...box(tone, 15) });
    });
  } else {
    slide.addShape(pptx.ShapeType.rect, { x: MARGIN, y: closing ? 3.95 : 4.6, w: 1.6, h: 0.08, ...box(theme.coverInk) });
  }
  const textW = studio ? W - 2 * MARGIN - 3.4 : W - 2 * MARGIN;
  if (closing) {
    slide.addText(s.title, { x: MARGIN, y: 2.4, w: textW, h: 1.4, fontFace: theme.font, fontSize: 48, bold: true, color: theme.coverInk, valign: "bottom" });
    if (s.subtitle) slide.addText(s.subtitle, { x: MARGIN, y: 4.2, w: textW, h: 0.7, fontFace: theme.font, fontSize: 24, color: theme.coverMuted });
    return;
  }
  slide.addText(s.title, { x: MARGIN, y: 1.4, w: textW, h: 2.3, fontFace: theme.font, fontSize: 42, bold: true, color: theme.coverInk, valign: "bottom", fit: "shrink" });
  if (s.subtitle) {
    slide.addText(s.subtitle, { x: MARGIN, y: 3.8, w: textW, h: 0.75, fontFace: theme.font, fontSize: 22, color: theme.coverMuted, valign: "top", fit: "shrink" });
  }
  slide.addText(s.bullets.join("\n"), { x: MARGIN, y: 5.0, w: textW, h: 1.2, fontFace: theme.font, fontSize: 20, color: theme.coverInk, valign: "top" });
}

function bullets({ slide, s, theme, studio }: Draw, x: number, y: number, w: number) {
  slide.addText(
    s.bullets.map((text) => ({
      text,
      options: { bullet: studio ? { code: "25A0", indent: 24 } : { indent: 24 }, paraSpaceAfter: 12, breakLine: true },
    })),
    { x, y, w, h: H - y - 0.85, fontFace: theme.font, fontSize: s.kind === "source" ? 18 : 22, color: theme.ink, valign: "top", fit: "shrink" },
  );
}

function contentSlide(d: Draw, deckTitle: string, index: number, total: number) {
  const { pptx, slide, s, theme, place, studio } = d;
  slide.background = { color: "FFFFFF" };
  if (!studio) {
    slide.addText(s.title, { x: MARGIN, y: 0.5, w: W - 2 * MARGIN, h: 1.1, fontFace: theme.font, fontSize: 34, bold: true, color: theme.ink, valign: "bottom", fit: "shrink" });
    slide.addShape(pptx.ShapeType.rect, { x: MARGIN, y: 1.75, w: 0.9, h: 0.06, ...box(theme.ink) });
    bullets(d, MARGIN, 2.1, W - 2 * MARGIN);
    footer(d, deckTitle, index, total);
    return;
  }
  if (place.opensPart) {
    // Section break: a full-height panel in the part's tone with the part number.
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: PANEL, h: H, ...box(place.tone) });
    slide.addShape(pptx.ShapeType.ellipse, { x: -1.2, y: H - 2.6, w: 3.4, h: 3.4, ...box("FFFFFF", 85) });
    slide.addText(String(place.part).padStart(2, "0"), { x: 0.45, y: 0.6, w: PANEL - 0.6, h: 1.6, fontFace: theme.font, fontSize: 72, bold: true, color: "FFFFFF" });
    const left = PANEL + 0.6;
    slide.addText(s.title, { x: left, y: 0.5, w: W - left - MARGIN, h: 1.2, fontFace: theme.font, fontSize: 32, bold: true, color: place.tone, valign: "bottom", fit: "shrink" });
    slide.addShape(pptx.ShapeType.rect, { x: left, y: 1.85, w: 1.2, h: 0.08, ...box(place.tone) });
    bullets(d, left, 2.2, W - left - MARGIN);
    footer(d, deckTitle, index, total, left);
    return;
  }
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.18, ...box(place.tone) });
  slide.addShape(pptx.ShapeType.ellipse, { x: W - 1.5, y: 0.5, w: 0.8, h: 0.8, ...box(place.tone, 70) });
  slide.addText(s.title, { x: MARGIN, y: 0.5, w: W - 2 * MARGIN - 1.2, h: 1.1, fontFace: theme.font, fontSize: 32, bold: true, color: theme.ink, valign: "bottom", fit: "shrink" });
  slide.addShape(pptx.ShapeType.rect, { x: MARGIN, y: 1.75, w: 1.2, h: 0.08, ...box(place.tone) });
  bullets(d, MARGIN, 2.1, W - 2 * MARGIN);
  footer(d, deckTitle, index, total);
}

/** An uploaded figure shown on its own slide, with its numbered caption line. */
export type PptxFigure = { caption: string; data: Uint8Array; mediaType: "image/png" | "image/jpeg"; width: number; height: number };

function figureSlide(d: Draw, figure: PptxFigure, deckTitle: string, index: number, total: number) {
  const { slide, theme } = d;
  slide.background = { color: "FFFFFF" };
  const boxW = W - 2 * MARGIN;
  const boxH = H - 0.5 - 1.6;
  const scale = Math.min(boxW / figure.width, boxH / figure.height);
  const w = figure.width * scale;
  const h = figure.height * scale;
  slide.addImage({
    data: `${figure.mediaType};base64,${Buffer.from(figure.data).toString("base64")}`,
    x: (W - w) / 2,
    y: 0.5 + (boxH - h) / 2,
    w,
    h,
  });
  slide.addText(figure.caption, { x: MARGIN, y: H - 1.45, w: boxW, h: 0.8, fontFace: theme.font, fontSize: 16, color: theme.ink, align: "center", valign: "top", fit: "shrink" });
  footer(d, deckTitle, index, total);
}

/**
 * Builds the .pptx for a stored deck, 16:9 with speaker notes, in the deck's style: Ink (black, white
 * and grey, strong type and open space) or Studio (a tone per part of the talk, shapes, and a coloured
 * panel where each part begins). Uploaded figures get a slide each, before the sources slide.
 */
export async function buildPptx(
  deck: Deck,
  meta: { author?: string; trace?: string; watermark?: string } = {},
  figures: PptxFigure[] = [],
): Promise<Buffer> {
  const style = deck.style ?? DEFAULT_SLIDE_STYLE;
  const theme = SLIDE_THEMES[style];
  const places = slidePlaces(deck, theme);
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  if (meta.author) pptx.author = meta.author;
  // Kept in the file properties only, so the slides stay clean.
  if (meta.trace) pptx.subject = meta.trace;
  pptx.theme = { headFontFace: theme.font, bodyFontFace: theme.font };

  const total = deck.slides.length + figures.length;
  const end = deck.slides.findIndex((s) => s.kind === "source" || s.kind === "closing");
  const figuresAt = end < 0 ? deck.slides.length : end;
  const mark = (slide: PptxGenJS.Slide) => {
    if (!meta.watermark) return;
    slide.addText(meta.watermark, { x: MARGIN, y: H - 0.45, w: W - 2 * MARGIN, h: 0.3, fontFace: theme.font, fontSize: 10, color: "8C8C8C", align: "center" });
  };
  let index = 0;
  const addFigures = () =>
    figures.forEach((figure) => {
      index++;
      const slide = pptx.addSlide();
      figureSlide({ pptx, slide, s: deck.slides[0], theme, place: places[0], studio: false }, figure, deck.title, index, total);
      mark(slide);
    });
  deck.slides.forEach((s, i) => {
    if (i === figuresAt) addFigures();
    index++;
    const slide = pptx.addSlide();
    const d: Draw = { pptx, slide, s, theme, place: places[i], studio: style === "studio" };
    if (s.kind === "title" || s.kind === "closing") coverSlide(d, s.kind === "closing");
    else contentSlide(d, deck.title, index, total);
    mark(slide);
    if (s.notes) slide.addNotes(s.notes);
  });
  if (figuresAt === deck.slides.length) addFigures();

  const out = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(out) ? out : Buffer.from(out as ArrayBuffer);
}
