/**
 * Slide styles shared by the PowerPoint file (`pptx.ts`) and the on-screen preview, so both draw the same
 * deck. Colours are hex without "#". Client-safe.
 */
import type { Deck, SlideStyle } from "./schema";

export type SlideTheme = {
  font: string;
  /** Title and closing slides. */
  coverBg: string;
  coverInk: string;
  coverMuted: string;
  ink: string;
  muted: string;
  line: string;
  /** One tone per part of the talk (Ink has a single black tone). */
  tones: string[];
  /** Tone for the source slide. */
  neutral: string;
};

export const SLIDE_THEMES: Record<SlideStyle, SlideTheme> = {
  ink: {
    font: "Arial",
    coverBg: "111111",
    coverInk: "FFFFFF",
    coverMuted: "BDBDBD",
    ink: "111111",
    muted: "6B6B6B",
    line: "D4D4D4",
    tones: ["111111"],
    neutral: "6B6B6B",
  },
  studio: {
    font: "Calibri",
    coverBg: "1E1B4B",
    coverInk: "FFFFFF",
    coverMuted: "C7D2FE",
    ink: "1F2937",
    muted: "6B7280",
    line: "E5E7EB",
    tones: ["4F46E5", "0F766E", "D97706", "DB2777"],
    neutral: "475569",
  },
};

export type SlidePlace = {
  tone: string;
  /** 1-based part of the talk; 0 for title, source and closing slides. */
  part: number;
  /** First content slide of its part (Studio marks it as a section break). */
  opensPart: boolean;
};

/** Content slides split into up to four parts of the talk, each with its own tone. */
export function slidePlaces(deck: Deck, theme: SlideTheme): SlidePlace[] {
  const content = deck.slides.filter((s) => s.kind === "content").length;
  const parts = Math.max(1, Math.min(4, Math.round(content / 3)));
  let seen = 0;
  let lastPart = 0;
  return deck.slides.map((s) => {
    if (s.kind === "source") return { tone: theme.neutral, part: 0, opensPart: false };
    if (s.kind !== "content") return { tone: theme.tones[0], part: 0, opensPart: false };
    const part = Math.floor((seen * parts) / content) + 1;
    seen++;
    const opensPart = parts > 1 && part !== lastPart;
    lastPart = part;
    return { tone: theme.tones[(part - 1) % theme.tones.length], part, opensPart };
  });
}
