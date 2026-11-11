import type { SlideMode } from "./deck-theme";

/** An image taken from the uploaded document, with its pixel size so it is fitted, never cropped. */
export type DeckImage = {
  /** Stable id the slide plan refers to ("img3"). */
  id: string;
  data: Uint8Array;
  mediaType: "image/png" | "image/jpeg";
  width: number;
  height: number;
  /** The document's own caption or alt text; never invented. */
  caption?: string;
};

export type Card = { heading: string; body: string };
export type Step = { heading: string; body?: string };

export const LAYOUT_IDS = ["cover", "text", "cards", "split", "full-photo", "gallery", "diagram", "process", "table", "closing"] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

/** One slide of a designed deck. `notes` are the presenter's notes, drawn from the document. */
export type LayoutSlide = { notes?: string; /** Ids of the document blocks the slide draws on (traceability; not drawn). */ sources?: string[] } & (
  | { layout: "cover"; title: string; subtitle?: string; byline?: string[] }
  | { layout: "text"; title: string; paragraphs: string[] }
  | { layout: "cards"; title: string; cards: Card[] }
  | { layout: "split"; title: string; paragraphs: string[]; images: DeckImage[] }
  | { layout: "full-photo"; title?: string; caption?: string; image: DeckImage }
  | { layout: "gallery"; title: string; images: DeckImage[] }
  | { layout: "diagram"; title: string; image: DeckImage; caption?: string }
  | { layout: "process"; title: string; steps: Step[] }
  | { layout: "table"; title: string; header: string[]; rows: string[][] }
  | { layout: "closing"; title: string; subtitle?: string }
);

export type DesignedDeck = { title: string; slides: LayoutSlide[] };

/** Per-slide context the builder passes to a layout. */
export type DrawContext = { mode: SlideMode; deckTitle: string; number: number };
