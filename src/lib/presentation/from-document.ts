import "server-only";
import { generate } from "@/lib/ai/generate";
import type { GenerateResult } from "@/lib/ai/types";
import type { SourceDoc } from "@/lib/uploads/docx-structure";
import { buildDesignedPptx } from "./build-deck";
import { DEFAULT_DECK_THEME, type DeckTheme } from "./deck-theme";
import type { LayoutSlide } from "./layout-types";
import { buildPlanMessage, DECK_PLAN_SYSTEM, deckPlanSchema, parseDeckPlan, resolvePlan, type DeckOptions, type DeckPlan, type GenerationNote } from "./plan";
import { hasStructure, serializeBlocks } from "./source-doc";

/** Characters of document blocks sent to the planner (about 30,000 tokens). */
export const PLAN_BLOCK_CHARS = 120_000;

const RETRY_NOTE = "\n\nNote: the previous answer was not valid JSON for the required structure. Return only the JSON object, with every field present on every slide.";

export class DeckPlanError extends Error {
  constructor() {
    super("The slide plan could not be read.");
    this.name = "DeckPlanError";
  }
}

export type PlannedDeck = { plan: DeckPlan; results: GenerateResult[]; shortened: boolean };

/** Asks the model for a slide plan from the document's blocks (one retry on invalid output). */
export async function planDeck(doc: SourceDoc, options: DeckOptions): Promise<PlannedDeck> {
  const { text, shortened } = serializeBlocks(doc.blocks, PLAN_BLOCK_CHARS);
  const message = buildPlanMessage({ blocksText: text, shortened, options, structured: hasStructure(doc.blocks), imageCount: doc.images.length, blockCount: doc.blocks.length });
  const results: GenerateResult[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await generate({
      task: "presentation",
      system: DECK_PLAN_SYSTEM,
      messages: [{ role: "user", content: attempt ? message + RETRY_NOTE : message }],
      schema: { name: "deck_plan", schema: deckPlanSchema },
      parseOutput: false,
    });
    results.push(result);
    const plan = parseDeckPlan(result.text);
    if (plan) return { plan, results, shortened };
  }
  throw new DeckPlanError();
}

export type ResolvedDeck = { slides: LayoutSlide[]; title: string; note: GenerationNote; results: GenerateResult[] };

/** Document → plan → layout slides and the generation note (one model call, plus one retry on invalid output). */
export async function planAndResolve(doc: SourceDoc, options: DeckOptions, cover: { title?: string | null; byline?: string[] } = {}): Promise<ResolvedDeck> {
  const { plan, results, shortened } = await planDeck(doc, options);
  const resolved = resolvePlan(plan, doc, options);
  if (shortened) resolved.note.assumptions.push("The document is long, so long paragraphs were shortened before planning; slides use only what was shown.");
  if (doc.origin === "pdf") resolved.note.assumptions.push("PDF: headings were inferred from the text, and only figures with captions were extracted.");
  if (doc.origin === "text") resolved.note.assumptions.push("This file type has no pictures or headings to read, so only its text was used.");
  const title = cover.title?.trim() || resolved.title;
  const byline = (cover.byline ?? []).map((l) => l.trim()).filter(Boolean);
  const slides = resolved.slides.map((s) => (s.layout === "cover" ? { ...s, title, ...(byline.length ? { byline } : {}) } : s));
  return { slides, title, note: resolved.note, results };
}

/** Layout slides to the editable .pptx, in memory. */
export async function buildDeckFile(title: string, slides: LayoutSlide[], theme: DeckTheme = DEFAULT_DECK_THEME): Promise<Buffer> {
  return buildDesignedPptx({ title, slides }, theme);
}
