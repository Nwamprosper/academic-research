import "server-only";
import PptxGenJS from "pptxgenjs";
import { pickModes } from "./deck-modes";
import { DEFAULT_DECK_THEME, type DeckTheme } from "./deck-theme";
import { drawLayout, TABLE_MAX_ROWS } from "./layouts";
import type { DesignedDeck, LayoutSlide } from "./layout-types";

export { pickModes };

/** Tables longer than one slide continue on following slides ("(2/3)") instead of shrinking to unreadable. */
export function splitTables(slides: LayoutSlide[]): LayoutSlide[] {
  return slides.flatMap((s): LayoutSlide[] => {
    if (s.layout !== "table" || s.rows.length <= TABLE_MAX_ROWS) return [s];
    const parts = Math.ceil(s.rows.length / TABLE_MAX_ROWS);
    return Array.from({ length: parts }, (_, i) => ({
      ...s,
      title: `${s.title} (${i + 1}/${parts})`,
      rows: s.rows.slice(i * TABLE_MAX_ROWS, (i + 1) * TABLE_MAX_ROWS),
      notes: i === 0 ? s.notes : undefined,
    }));
  });
}

/**
 * Builds the editable .pptx for a designed deck: 16:9, native text boxes, shapes and tables, embedded
 * images, speaker notes. Everything is built in memory; no temporary file is written.
 */
export async function buildDesignedPptx(deck: DesignedDeck, theme: DeckTheme = DEFAULT_DECK_THEME, meta: { author?: string } = {}): Promise<Buffer> {
  const slides = splitTables(deck.slides);
  const modes = pickModes(slides);
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  if (meta.author) pptx.author = meta.author;
  pptx.theme = { headFontFace: theme.fonts.title, bodyFontFace: theme.fonts.body };
  slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    drawLayout(pptx, slide, s, theme, { mode: modes[i], deckTitle: deck.title, number: i + 1 });
    if (s.notes) slide.addNotes(s.notes);
  });
  const out = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(out) ? out : Buffer.from(out as ArrayBuffer);
}
