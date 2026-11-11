import type { SlideMode } from "./deck-theme";
import type { LayoutId } from "./layout-types";

/** Layouts with a fixed mode: the opening and closing are dark, photos sit on dark, diagrams and tables on light. */
const FIXED_MODE: Partial<Record<LayoutId, SlideMode>> = {
  cover: "dark",
  closing: "dark",
  "full-photo": "dark",
  split: "light",
  gallery: "light",
  diagram: "light",
  table: "light",
};

/**
 * Alternates dark and light: slides with a fixed mode keep it; text, cards and process slides take the
 * opposite of the slide before (dark after light, light after dark or a fixed-mode slide).
 */
export function pickModes(slides: { layout: LayoutId }[]): SlideMode[] {
  const modes: SlideMode[] = [];
  slides.forEach((s, i) => {
    const prev = modes[i - 1];
    modes.push(FIXED_MODE[s.layout] ?? (prev === "light" ? "dark" : "light"));
  });
  return modes;
}
