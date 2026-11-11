/**
 * The one place that decides how a document-to-presentation deck looks. Layout code (`layouts.ts`) reads
 * only this object: no colour, font, size or spacing is written anywhere else, so a different look is a
 * different `DeckTheme`, not a change to layout code. Client-safe (plain data).
 */

/** Hex colours without "#", as pptxgenjs expects them. */
export type DeckPalette = {
  /** Dark slide background, and dark text on light slides' accents. */
  deep: string;
  /** Light slide background. */
  paper: string;
  accent: string;
  accentSoft: string;
  text: string;
  muted: string;
  /** Card and table surfaces, and text on dark slides' accents. */
  surface: string;
};

export type DeckTheme = {
  name: string;
  palette: DeckPalette;
  fonts: { title: string; body: string };
  /** Slide size in inches (16:9). */
  slide: { width: number; height: number };
  /** Spacing in inches. */
  space: { margin: number; gap: number; footerHeight: number; titleTop: number; titleHeight: number; bodyTop: number };
  /** Font sizes in points. */
  size: { cover: number; closing: number; title: number; body: number; small: number; footer: number; cardHeading: number; step: number; tableHeader: number; tableBody: number };
};

export const DEFAULT_DECK_THEME: DeckTheme = {
  name: "teal-paper",
  palette: {
    deep: "10343a",
    paper: "f5f1e8",
    accent: "e4793a",
    accentSoft: "f2b27f",
    text: "1d2b2e",
    muted: "5d6b6e",
    surface: "ffffff",
  },
  fonts: { title: "Georgia", body: "Arial" },
  slide: { width: 13.333, height: 7.5 },
  space: { margin: 0.8, gap: 0.35, footerHeight: 0.5, titleTop: 0.55, titleHeight: 1.1, bodyTop: 2.0 },
  size: { cover: 44, closing: 48, title: 32, body: 20, small: 14, footer: 11, cardHeading: 20, step: 18, tableHeader: 14, tableBody: 13 },
};

export type SlideMode = "dark" | "light";

/** Colours for text and shapes on a slide in the given mode. */
export type ModeColors = { background: string; title: string; body: string; muted: string; accent: string; accentSoft: string; surface: string; onSurface: string };

export function modeColors(theme: DeckTheme, mode: SlideMode): ModeColors {
  const p = theme.palette;
  return mode === "dark"
    ? { background: p.deep, title: p.paper, body: p.paper, muted: p.accentSoft, accent: p.accent, accentSoft: p.accentSoft, surface: p.surface, onSurface: p.text }
    : { background: p.paper, title: p.deep, body: p.text, muted: p.muted, accent: p.accent, accentSoft: p.accentSoft, surface: p.surface, onSurface: p.text };
}
