import "server-only";
import type PptxGenJS from "pptxgenjs";
import { modeColors, type DeckTheme, type ModeColors } from "./deck-theme";
import type { DeckImage, DrawContext, LayoutSlide } from "./layout-types";

/**
 * The ten reusable layouts. Every colour, font, size and distance comes from the `DeckTheme` passed in;
 * this file contains no colour or font literals, so the look can change without touching layout code.
 */

export const MAX_CARDS = 4;
export const MAX_GALLERY = 4;
export const MAX_STEPS = 6;
/** Table rows that fit one slide; the builder splits longer tables across slides. */
export const TABLE_MAX_ROWS = 8;

type Draw<S extends LayoutSlide = LayoutSlide> = {
  pptx: PptxGenJS;
  slide: PptxGenJS.Slide;
  s: S;
  theme: DeckTheme;
  ctx: DrawContext;
  c: ModeColors;
};

type Box = { x: number; y: number; w: number; h: number };

const flat = (color: string, transparency = 0) => ({ fill: { color, transparency }, line: { color, transparency, width: 0 } });

/** Largest size that fits the box with the image's own proportions, centred. Never crops or stretches. */
export function fitImage(image: { width: number; height: number }, box: Box): Box {
  const scale = Math.min(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

function placeImage({ slide }: Draw, image: DeckImage, box: Box, altText?: string) {
  const at = fitImage(image, box);
  slide.addImage({ data: `${image.mediaType};base64,${Buffer.from(image.data).toString("base64")}`, ...at, altText: altText ?? image.caption ?? "" });
  return at;
}

/** Equal column boxes across a band, with the theme's gap between them. */
function columns(count: number, band: Box, gap: number): Box[] {
  const w = (band.w - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => ({ x: band.x + i * (w + gap), y: band.y, w, h: band.h }));
}

function content({ theme }: Draw): Box {
  const { slide: size, space } = theme;
  return { x: space.margin, y: space.bodyTop, w: size.width - 2 * space.margin, h: size.height - space.bodyTop - space.footerHeight - space.gap };
}

function heading({ slide, s, theme, c }: Draw<Extract<LayoutSlide, { title: string }>>, width?: number) {
  const { space, size, fonts, slide: dims } = theme;
  const w = width ?? dims.width - 2 * space.margin;
  slide.addText(s.title, { x: space.margin, y: space.titleTop, w, h: space.titleHeight, fontFace: fonts.title, fontSize: size.title, bold: true, color: c.title, valign: "bottom", fit: "shrink" });
  slide.addShape("rect", { x: space.margin, y: space.titleTop + space.titleHeight + 0.15, w: 1.1, h: 0.07, ...flat(c.accent) });
}

function footer({ slide, theme, ctx, c }: Draw) {
  const { space, size, fonts, slide: dims } = theme;
  const y = dims.height - space.footerHeight - 0.1;
  slide.addText(ctx.deckTitle, { x: space.margin, y, w: dims.width - 2 * space.margin - 1.2, h: space.footerHeight, fontFace: fonts.body, fontSize: size.footer, color: c.muted, valign: "middle", fit: "shrink" });
  slide.addText(String(ctx.number), { x: dims.width - space.margin - 1, y, w: 1, h: space.footerHeight, fontFace: fonts.body, fontSize: size.footer, color: c.muted, align: "right", valign: "middle" });
}

function paragraphRuns(paragraphs: string[], gap: number) {
  return paragraphs.map((text) => ({ text, options: { breakLine: true, paraSpaceAfter: gap * 36 } }));
}

function body({ slide, theme, c }: Draw, paragraphs: string[], box: Box) {
  slide.addText(paragraphRuns(paragraphs, theme.space.gap), { ...box, fontFace: theme.fonts.body, fontSize: theme.size.body, color: c.body, valign: "top", fit: "shrink" });
}

function caption({ slide, theme, c }: Draw, text: string, box: Box) {
  slide.addText(text, { ...box, fontFace: theme.fonts.body, fontSize: theme.size.small, italic: true, color: c.muted, align: "center", valign: "top", fit: "shrink" });
}

function start(d: Draw) {
  d.slide.background = { color: d.c.background };
}

export function drawCover(d: Draw<Extract<LayoutSlide, { layout: "cover" }>>) {
  const { pptx, slide, s, theme, c } = d;
  const { space, size, fonts, slide: dims } = theme;
  start(d);
  slide.addShape(pptx.ShapeType.ellipse, { x: dims.width - 4.6, y: -1.2, w: 5.2, h: 5.2, ...flat(c.accent, 15) });
  slide.addShape(pptx.ShapeType.ellipse, { x: dims.width - 3.2, y: 2.6, w: 3.2, h: 3.2, ...flat(c.accentSoft, 35) });
  const w = dims.width - 2 * space.margin - 3.4;
  slide.addText(s.title, { x: space.margin, y: 1.5, w, h: 2.6, fontFace: fonts.title, fontSize: size.cover, bold: true, color: c.title, valign: "bottom", fit: "shrink" });
  slide.addShape(pptx.ShapeType.rect, { x: space.margin, y: 4.3, w: 1.6, h: 0.08, ...flat(c.accent) });
  if (s.subtitle) slide.addText(s.subtitle, { x: space.margin, y: 4.55, w, h: 0.9, fontFace: fonts.body, fontSize: size.body + 2, color: c.muted, valign: "top", fit: "shrink" });
  if (s.byline?.length) slide.addText(s.byline.join("\n"), { x: space.margin, y: 5.7, w, h: 1, fontFace: fonts.body, fontSize: size.small + 2, color: c.body, valign: "top", fit: "shrink" });
}

export function drawText(d: Draw<Extract<LayoutSlide, { layout: "text" }>>) {
  start(d);
  heading(d);
  body(d, d.s.paragraphs, content(d));
  footer(d);
}

export function drawCards(d: Draw<Extract<LayoutSlide, { layout: "cards" }>>) {
  const { pptx, slide, s, theme, c } = d;
  start(d);
  heading(d);
  const cards = s.cards.slice(0, MAX_CARDS);
  const area = content(d);
  columns(cards.length, { ...area, h: Math.min(area.h, 3.9) }, theme.space.gap).forEach((box, i) => {
    slide.addShape(pptx.ShapeType.rect, { ...box, ...flat(c.surface) });
    slide.addShape(pptx.ShapeType.rect, { x: box.x, y: box.y, w: box.w, h: 0.12, ...flat(i % 2 ? c.accentSoft : c.accent) });
    const pad = 0.25;
    slide.addText(cards[i].heading, { x: box.x + pad, y: box.y + 0.3, w: box.w - 2 * pad, h: 0.9, fontFace: theme.fonts.title, fontSize: theme.size.cardHeading, bold: true, color: c.onSurface, valign: "top", fit: "shrink" });
    slide.addText(cards[i].body, { x: box.x + pad, y: box.y + 1.25, w: box.w - 2 * pad, h: box.h - 1.45, fontFace: theme.fonts.body, fontSize: theme.size.small + 1, color: c.onSurface, valign: "top", fit: "shrink" });
  });
  footer(d);
}

export function drawSplit(d: Draw<Extract<LayoutSlide, { layout: "split" }>>) {
  const { s, theme } = d;
  start(d);
  const area = content(d);
  const textW = area.w * 0.5;
  heading(d, textW);
  body(d, s.paragraphs, { x: area.x, y: area.y, w: textW - theme.space.gap / 2, h: area.h });
  const images = s.images.slice(0, 2);
  const right: Box = { x: area.x + textW + theme.space.gap / 2, y: theme.space.titleTop, w: area.w - textW - theme.space.gap / 2, h: theme.slide.height - theme.space.titleTop - theme.space.footerHeight - theme.space.gap };
  const slots = images.length === 2 ? [{ ...right, h: (right.h - theme.space.gap) / 2 }, { ...right, y: right.y + (right.h + theme.space.gap) / 2, h: (right.h - theme.space.gap) / 2 }] : [right];
  images.forEach((image, i) => placeImage(d, image, slots[i]));
  footer(d);
}

export function drawFullPhoto(d: Draw<Extract<LayoutSlide, { layout: "full-photo" }>>) {
  const { slide, s, theme, c } = d;
  const { space, slide: dims, size, fonts } = theme;
  start(d);
  const band = s.title || s.caption ? 1.1 : 0;
  placeImage(d, s.image, { x: 0, y: 0, w: dims.width, h: dims.height - band });
  if (band) {
    slide.addText([{ text: s.title ?? "", options: { bold: true, fontFace: fonts.title, fontSize: size.body, breakLine: true } }, { text: s.caption ?? "", options: { fontFace: fonts.body, fontSize: size.small } }], {
      x: space.margin, y: dims.height - band, w: dims.width - 2 * space.margin - 1.2, h: band, color: c.body, valign: "middle", fit: "shrink",
    });
  }
  slide.addText(String(d.ctx.number), { x: dims.width - space.margin - 1, y: dims.height - band, w: 1, h: band || space.footerHeight, fontFace: fonts.body, fontSize: size.footer, color: c.muted, align: "right", valign: "middle" });
}

export function drawGallery(d: Draw<Extract<LayoutSlide, { layout: "gallery" }>>) {
  const { s, theme } = d;
  start(d);
  heading(d);
  const images = s.images.slice(0, MAX_GALLERY);
  const area = content(d);
  const capH = 0.6;
  const cells = images.length === 4 ? [...columns(2, { ...area, h: (area.h - theme.space.gap) / 2 }, theme.space.gap), ...columns(2, { ...area, y: area.y + (area.h + theme.space.gap) / 2, h: (area.h - theme.space.gap) / 2 }, theme.space.gap)] : columns(images.length, area, theme.space.gap);
  images.forEach((image, i) => {
    const cell = cells[i];
    const at = placeImage(d, image, { ...cell, h: cell.h - (image.caption ? capH : 0) });
    if (image.caption) caption(d, image.caption, { x: cell.x, y: at.y + at.h + 0.05, w: cell.w, h: capH - 0.05 });
  });
  footer(d);
}

export function drawDiagram(d: Draw<Extract<LayoutSlide, { layout: "diagram" }>>) {
  const { s } = d;
  start(d);
  heading(d);
  const area = content(d);
  const capH = s.caption ? 0.7 : 0;
  const at = placeImage(d, s.image, { ...area, h: area.h - capH });
  if (s.caption) caption(d, s.caption, { x: area.x, y: at.y + at.h + 0.05, w: area.w, h: capH - 0.05 });
  footer(d);
}

export function drawProcess(d: Draw<Extract<LayoutSlide, { layout: "process" }>>) {
  const { pptx, slide, s, theme, c } = d;
  start(d);
  heading(d);
  const steps = s.steps.slice(0, MAX_STEPS);
  const area = content(d);
  const perRow = steps.length <= 4 ? steps.length : 3;
  const rows = Math.ceil(steps.length / perRow);
  const rowH = (area.h - theme.space.gap * (rows - 1)) / rows;
  const dot = 0.7;
  steps.forEach((step, i) => {
    const row = Math.floor(i / perRow);
    const box = columns(perRow, { ...area, y: area.y + row * (rowH + theme.space.gap), h: rowH }, theme.space.gap)[i % perRow];
    slide.addShape(pptx.ShapeType.ellipse, { x: box.x, y: box.y, w: dot, h: dot, ...flat(c.accent) });
    slide.addText(String(i + 1), { x: box.x, y: box.y, w: dot, h: dot, fontFace: theme.fonts.title, fontSize: theme.size.step, bold: true, color: c.onSurface, align: "center", valign: "middle" });
    slide.addText(step.heading, { x: box.x, y: box.y + dot + 0.1, w: box.w, h: 0.6, fontFace: theme.fonts.title, fontSize: theme.size.step, bold: true, color: c.title, valign: "top", fit: "shrink" });
    if (step.body) slide.addText(step.body, { x: box.x, y: box.y + dot + 0.7, w: box.w, h: Math.max(0.6, rowH - dot - 0.7), fontFace: theme.fonts.body, fontSize: theme.size.small + 1, color: c.body, valign: "top", fit: "shrink" });
  });
  footer(d);
}

export function drawTable(d: Draw<Extract<LayoutSlide, { layout: "table" }>>) {
  const { slide, s, theme, c } = d;
  start(d);
  heading(d);
  const area = content(d);
  const cell = (text: string, options: PptxGenJS.TableCellProps): PptxGenJS.TableCell => ({ text, options: { fontFace: theme.fonts.body, valign: "middle", margin: 0.08, ...options } });
  const header = s.header.map((text) => cell(text, { bold: true, fontSize: theme.size.tableHeader, color: c.onSurface, fill: { color: c.accentSoft } }));
  const rows = s.rows.slice(0, TABLE_MAX_ROWS).map((row) => row.map((text) => cell(text, { fontSize: theme.size.tableBody, color: c.onSurface, fill: { color: c.surface } })));
  slide.addTable([header, ...rows], { x: area.x, y: area.y, w: area.w, colW: Array(s.header.length).fill(area.w / s.header.length), border: { type: "solid", color: c.accentSoft, pt: 0.75 } });
  footer(d);
}

export function drawClosing(d: Draw<Extract<LayoutSlide, { layout: "closing" }>>) {
  const { pptx, slide, s, theme, c } = d;
  const { space, size, fonts, slide: dims } = theme;
  start(d);
  slide.addShape(pptx.ShapeType.ellipse, { x: -1.4, y: dims.height - 3.2, w: 4.2, h: 4.2, ...flat(c.accent, 20) });
  slide.addText(s.title, { x: space.margin, y: 2.3, w: dims.width - 2 * space.margin, h: 1.6, fontFace: fonts.title, fontSize: size.closing, bold: true, color: c.title, align: "center", valign: "bottom", fit: "shrink" });
  slide.addShape(pptx.ShapeType.rect, { x: dims.width / 2 - 0.8, y: 4.15, w: 1.6, h: 0.08, ...flat(c.accent) });
  if (s.subtitle) slide.addText(s.subtitle, { x: space.margin, y: 4.4, w: dims.width - 2 * space.margin, h: 0.9, fontFace: fonts.body, fontSize: size.body + 2, color: c.muted, align: "center", valign: "top", fit: "shrink" });
  footer(d);
}

/** Draws one slide in its layout. `theme` is the only source of look. */
export function drawLayout(pptx: PptxGenJS, slide: PptxGenJS.Slide, s: LayoutSlide, theme: DeckTheme, ctx: DrawContext) {
  const base = { pptx, slide, theme, ctx, c: modeColors(theme, ctx.mode) };
  switch (s.layout) {
    case "cover": return drawCover({ ...base, s });
    case "text": return drawText({ ...base, s });
    case "cards": return drawCards({ ...base, s });
    case "split": return drawSplit({ ...base, s });
    case "full-photo": return drawFullPhoto({ ...base, s });
    case "gallery": return drawGallery({ ...base, s });
    case "diagram": return drawDiagram({ ...base, s });
    case "process": return drawProcess({ ...base, s });
    case "table": return drawTable({ ...base, s });
    case "closing": return drawClosing({ ...base, s });
  }
}
