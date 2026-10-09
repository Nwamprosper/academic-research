/** Client-safe figure types, limits and the parser for the caption suggestion. */

/** Figures per project (decision of 8 October 2026); each image is at most the plan's image size (10 MB). */
export const MAX_FIGURES = 30;
export const MAX_CAPTION = 300;
export const MAX_CREDIT = 300;
export const MAX_PLACEMENT = 300;

export const FIGURE_WARNINGS = ["small", "huge", "blurry", "people", "confidential", "text"] as const;
export type FigureWarning = (typeof FIGURE_WARNINGS)[number];

export type FigureStatus = "processing" | "ready" | "failed" | "missing";

export type FigureItem = {
  id: string;
  status: FigureStatus;
  error: string | null;
  caption: string;
  suggestedCaption: string | null;
  captionConfirmed: boolean;
  credit: string | null;
  rightsConfirmed: boolean;
  chapter: number | null;
  placement: string | null;
  warnings: FigureWarning[];
  width: number | null;
  height: number | null;
  /** A replacement image is being processed. */
  replacing: boolean;
  /** Private, owner-only image URL (changes when the image is replaced). */
  src: string | null;
};

/** Ready for the writer: an image, a confirmed caption and confirmed rights. */
export function usableFigure(f: Pick<FigureItem, "status" | "captionConfirmed" | "rightsConfirmed" | "caption">): boolean {
  return f.status === "ready" && f.captionConfirmed && f.rightsConfirmed && f.caption.trim().length > 0;
}

const STOP_WORDS = new Set(["the", "a", "an", "of", "and", "in", "on", "at", "to", "for", "with", "by", "from", "showing", "shows", "image", "photo", "photograph", "picture", "figure"]);
const words = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
      .map((w) => w.replace(/(ies|es|s)$/, "")),
  );

/** True when the student's caption shares no content word with the suggested one (a possible mismatch). */
export function captionsDiffer(caption: string, suggested: string | null): boolean {
  if (!suggested?.trim() || !caption.trim()) return false;
  const a = words(caption);
  const b = words(suggested);
  if (!a.size || !b.size) return false;
  return ![...a].some((w) => b.has(w));
}

export type CaptionReading = { caption: string | null; people: boolean; confidential: boolean; text: boolean };

/** Reads the CAPTION / PEOPLE / CONFIDENTIAL / TEXT reply; anything unexpected is ignored. */
export function parseCaptionReply(reply: string): CaptionReading {
  const field = (name: string) => reply.match(new RegExp(`^\\s*${name}:\\s*(.+)$`, "im"))?.[1]?.trim() ?? "";
  const yes = (name: string) => /^yes\b/i.test(field(name));
  const caption = field("CAPTION")
    .replace(/^["'“]+|["'”]+$/g, "")
    .replace(/[.\s]+$/, "")
    .replace(/\s+/g, " ")
    .slice(0, MAX_CAPTION);
  return { caption: caption || null, people: yes("PEOPLE"), confidential: yes("CONFIDENTIAL"), text: yes("TEXT") };
}
