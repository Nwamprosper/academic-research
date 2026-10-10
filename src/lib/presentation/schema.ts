/**
 * Presentation decks: the writer's structured output, the stored deck (`Generation.content`, JSON) and
 * the pure helpers that assemble and read it. Client-safe (the output page previews the stored deck).
 */
import { z } from "zod";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";

export const MAX_BULLETS = 6;

/** What the writer returns: only the content slides (title, source and closing slides are added in code). */
export const presentationOutputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subtitle: z.string().trim().max(300),
  slides: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        bullets: z.array(z.string().trim().min(1).max(400)).min(1).max(10),
        notes: z.string().trim().max(3000),
      }),
    )
    .min(1)
    .max(30),
});

export type PresentationOutput = z.infer<typeof presentationOutputSchema>;

export type SlideKind = "title" | "content" | "source" | "closing";

export type Slide = { kind: SlideKind; title: string; subtitle?: string; bullets: string[]; notes: string };

/** Ink: black and white. Studio: a tone per part of the talk. */
export const SLIDE_STYLES = ["studio", "ink"] as const;
export type SlideStyle = (typeof SLIDE_STYLES)[number];
export const DEFAULT_SLIDE_STYLE: SlideStyle = "studio";

export function isSlideStyle(value: unknown): value is SlideStyle {
  return typeof value === "string" && (SLIDE_STYLES as readonly string[]).includes(value);
}

export type Deck = {
  version: 1;
  title: string;
  /** Missing on decks stored before the style choice; read as Studio. */
  style?: SlideStyle;
  slides: Slide[];
};

const deckSchema = z.object({
  version: z.literal(1),
  title: z.string(),
  style: z.enum(SLIDE_STYLES).optional(),
  slides: z.array(
    z.object({
      kind: z.enum(["title", "content", "source", "closing"]),
      title: z.string(),
      subtitle: z.string().optional(),
      bullets: z.array(z.string()),
      notes: z.string(),
    }),
  ),
});

function stripFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1];
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  return start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
}

/** Plain slide text: Markdown emphasis, bullets, source labels and stray whitespace removed. */
export function cleanSlideText(text: string): string {
  return text
    .replace(/\[(?:[PF]\d+:c\d+[^\]]*)\]/g, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parses and validates the writer's output; null when it is not valid JSON or does not match the schema. */
export function parsePresentationOutput(text: string): PresentationOutput | null {
  let raw: unknown;
  try {
    raw = JSON.parse(stripFence(text));
  } catch {
    return null;
  }
  const parsed = presentationOutputSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export type DeckDetails = {
  /** Presenter and institution from the confirmed project details; placeholders when missing. */
  presenter?: string;
  institution?: string;
  /** File names of the uploaded documents the slides were built from. */
  sources: string[];
  style?: SlideStyle;
};

/**
 * Full deck: title slide (title, presenter, institution), the content slides (bullets capped at six,
 * cleaned of Markdown and labels), a "Source" slide naming the uploaded documents, and a closing slide.
 */
export function assembleDeck(output: PresentationOutput, details: DeckDetails): Deck {
  const C = PRESENTATION_COPY.slides;
  const title = cleanSlideText(output.title) || C.untitled;
  const presenter = details.presenter?.trim() || C.presenterPlaceholder;
  const institution = details.institution?.trim() || C.institutionPlaceholder;
  const content: Slide[] = output.slides
    .map((s) => ({
      kind: "content" as const,
      title: cleanSlideText(s.title),
      bullets: s.bullets.map(cleanSlideText).filter(Boolean).slice(0, MAX_BULLETS),
      notes: s.notes.trim(),
    }))
    .filter((s) => s.title && s.bullets.length);
  return {
    version: 1,
    title,
    style: details.style ?? DEFAULT_SLIDE_STYLE,
    slides: [
      { kind: "title", title, subtitle: cleanSlideText(output.subtitle), bullets: [presenter, institution], notes: "" },
      ...content,
      { kind: "source", title: C.sourceTitle, bullets: details.sources.length ? details.sources.map(C.sourceLine) : [C.noSource], notes: "" },
      { kind: "closing", title: C.closingTitle, subtitle: C.closingSubtitle, bullets: [], notes: "" },
    ],
  };
}

/** Reads a stored deck (`Generation.content`); null when the content is not a deck. */
export function parseDeck(content: string | null | undefined): Deck | null {
  if (!content) return null;
  try {
    const parsed = deckSchema.safeParse(JSON.parse(content));
    return parsed.success ? (parsed.data as Deck) : null;
  } catch {
    return null;
  }
}

/** Plain-text outline of a deck (copying and accessibility). */
export function deckToText(deck: Deck): string {
  return deck.slides
    .map((s, i) => [`${i + 1}. ${s.title}`, s.subtitle ?? "", ...s.bullets.map((b) => `- ${b}`)].filter(Boolean).join("\n"))
    .join("\n\n");
}

/** Safe download name: ASCII letters, digits, spaces to dashes, at most 80 characters, ".pptx". */
export function pptxFileName(title: string): string {
  return slideFileBase(title) + ".pptx";
}

/** Same safe name with a ".pdf" extension. */
export function pdfFileName(title: string): string {
  return slideFileBase(title) + ".pdf";
}

function slideFileBase(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/[^A-Za-z0-9 _-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80)
    .replace(/-+$/, "");
  return base || "presentation";
}
