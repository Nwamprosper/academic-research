import "server-only";
import type { AIProvider } from "./errors";

/**
 * Every AI call names a task, never a model id. Change routing here only.
 *
 * Writing runs on Anthropic Claude only, split by workload so the coin prices stay affordable:
 * - opus: short, judgement-heavy synthesis where the strongest model matters most (results
 *   interpretation, the discussion of findings, gap analysis, the full document's abstract).
 * - sonnet: the long writing (literature review, background, every full-document chapter,
 *   IT reports, presentations) and structured work (edits, extraction, Q&A, citation checks, images).
 * - haiku: small helpers (preliminary pages, query rewrites, topic labels, basic summaries, the full
 *   document's running memory). Haiku takes no effort setting.
 *
 * `embed` is an optional capability: OpenAI embeddings are used only when `OPENAI_API_KEY` is set
 * (see `embeddingsEnabled`). Without it, retrieval uses Postgres full-text search alone.
 */
export const TASK_KINDS = [
  "paper-summary-basic",
  "paper-summary-detailed",
  "paper-summary-academic",
  "extract-fields",
  "format-guide",
  "qa",
  "edit",
  "validate-citations",
  "lit-review",
  "background",
  "discussion",
  "results-interpretation",
  "gap-analysis",
  "it-report",
  "presentation",
  "full-prelims",
  "full-chapter",
  "full-chapter-sonnet",
  "full-fit-upload",
  "full-abstract",
  "full-memory",
  "full-consistency",
  "query-rewrite",
  "topic-label",
  "image-read",
  "correction-read",
  "figure-caption",
  "chat-support",
  "embed",
] as const;

export type TaskKind = (typeof TASK_KINDS)[number];
export type GenerationTask = Exclude<TaskKind, "embed">;
export type ModelTier = "opus" | "sonnet" | "haiku" | "openai-embedding";
export type Effort = "low" | "medium" | "high";

export type TaskRoute = {
  provider: AIProvider;
  tier: ModelTier;
  /** Output token cap (`max_tokens`). */
  maxTokens: number;
  /** Sent only to models that still accept it; see `supportsTemperature`. */
  temperature: number;
  /** Effort (`output_config.effort`). Omitted unless set (the API default is high); see `supportsEffort`. */
  effort?: Effort;
  /** Budget for the retrieved-sources block in the prompt. */
  contextTokens: number;
};

export const DEFAULT_MODELS: Record<ModelTier, string> = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-4-5",
  "openai-embedding": "text-embedding-3-small",
};

export const MODEL_ENV: Record<ModelTier, string> = {
  opus: "ANTHROPIC_MODEL_OPUS",
  sonnet: "ANTHROPIC_MODEL_SONNET",
  haiku: "ANTHROPIC_MODEL_HAIKU",
  "openai-embedding": "OPENAI_EMBEDDING_MODEL",
};

export const API_KEY_ENV: Record<AIProvider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
};

export const DEFAULT_EMBEDDING_DIMENSIONS = 1536;

const opus = (maxTokens: number, contextTokens: number): TaskRoute => ({
  provider: "anthropic",
  tier: "opus",
  maxTokens,
  temperature: 0.3,
  contextTokens,
});

const sonnet = (maxTokens: number, contextTokens: number, temperature = 0.2, effort?: Effort): TaskRoute => ({
  provider: "anthropic",
  tier: "sonnet",
  maxTokens,
  temperature,
  ...(effort ? { effort } : {}),
  contextTokens,
});

const haiku = (maxTokens: number, contextTokens: number, temperature = 0.2): TaskRoute => ({
  provider: "anthropic",
  tier: "haiku",
  maxTokens,
  temperature,
  contextTokens,
});

export const TASK_ROUTES: Record<TaskKind, TaskRoute> = {
  "paper-summary-basic": haiku(900, 12_000, 0.2),
  "paper-summary-detailed": sonnet(4_000, 40_000),
  "paper-summary-academic": sonnet(4_000, 40_000),
  "extract-fields": sonnet(3_000, 40_000, 0, "medium"),
  /** An uploaded format guide read into a formatting and structure diff (never content). */
  "format-guide": sonnet(3_000, 40_000, 0, "medium"),
  qa: sonnet(2_000, 16_000),
  edit: sonnet(6_000, 24_000, 0.3),
  "validate-citations": sonnet(3_000, 24_000, 0),
  "lit-review": sonnet(10_000, 80_000, 0.3),
  background: sonnet(6_000, 60_000, 0.3),
  discussion: opus(8_000, 60_000),
  "results-interpretation": opus(6_000, 40_000),
  "gap-analysis": opus(5_000, 60_000),
  /** Industrial training report: long, built mostly from the brief and the user's uploads. */
  "it-report": sonnet(12_000, 40_000, 0.3),
  /** Slides (structured JSON) built only from the user's uploaded documents. */
  presentation: sonnet(8_000, 40_000, 0.2),
  /**
   * Full documents (src/lib/full-document): every chapter on sonnet ("full-chapter" keeps the larger
   * budgets for Chapters One and Two and for dissertations and theses); the abstract on opus. A chapter
   * longer than one call allows is written in section batches.
   */
  "full-prelims": haiku(2_500, 4_000, 0.3),
  "full-chapter": sonnet(16_000, 80_000, 0.3),
  "full-chapter-sonnet": sonnet(12_000, 60_000, 0.3),
  /** An uploaded chapter restructured to the template (the upload is the input, not retrieved sources). */
  "full-fit-upload": sonnet(16_000, 4_000, 0),
  "full-abstract": opus(1_500, 4_000),
  "full-memory": haiku(2_000, 2_000, 0),
  "full-consistency": sonnet(3_000, 4_000, 0, "medium"),
  "query-rewrite": haiku(200, 1_000, 0.2),
  "topic-label": haiku(60, 2_000, 0),
  /** Uploaded images: transcription and factual description (vision input). */
  "image-read": sonnet(6_000, 0, 0),
  /** Photos of marked pages: the printed text and the handwritten notes, kept apart (vision input). */
  "correction-read": sonnet(3_000, 0, 0),
  /** Uploaded figures: a suggested caption and checks for people, confidential material and text (vision input). */
  "figure-caption": haiku(250, 0, 0),
  /** The free help-centre chat. Short answers from the knowledge snapshot only. */
  "chat-support": haiku(700, 6_000, 0.3),
  embed: { provider: "openai", tier: "openai-embedding", maxTokens: 0, temperature: 0, contextTokens: 0 },
};

export type ResolvedRoute = TaskRoute & { task: TaskKind; model: string };

function envValue(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Plausible model id; rejects API keys pasted into a model variable so they are never sent or stored as a model. */
const MODEL_ID_RE = /^(?!sk-)[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;

export function modelForTier(tier: ModelTier): string {
  const override = envValue(MODEL_ENV[tier]);
  return override && MODEL_ID_RE.test(override) ? override : DEFAULT_MODELS[tier];
}

/** Set by the spend cap ("cheaper_model"): opus tasks run on sonnet until the cap window ends. */
let cheaperModels = false;

export function setCheaperModels(on: boolean) {
  cheaperModels = on;
}

/** Route + model id for a task, with env overrides applied at call time. */
export function resolveRoute(task: TaskKind): ResolvedRoute {
  const base = TASK_ROUTES[task];
  if (!base) throw new Error(`Unknown AI task: ${String(task)}`);
  const route = cheaperModels && base.tier === "opus" ? { ...base, tier: "sonnet" as const } : base;
  return { ...route, task, model: modelForTier(route.tier) };
}

/** Whether a provider key is configured (never reads or returns the value itself). */
export function hasApiKey(provider: AIProvider): boolean {
  return Boolean(envValue(API_KEY_ENV[provider]));
}

/** Vector embeddings are optional: on only when the embedding provider's key is set. */
export function embeddingsEnabled(): boolean {
  return hasApiKey(TASK_ROUTES.embed.provider);
}

export function embeddingDimensions(): number {
  const raw = envValue("OPENAI_EMBEDDING_DIMENSIONS");
  if (!raw) return DEFAULT_EMBEDDING_DIMENSIONS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_EMBEDDING_DIMENSIONS;
}

const LEGACY_CLAUDE = /^claude-(3|instant|2)/;

/**
 * Claude models released after Opus 4.6 reject any temperature other than 1, and OpenAI
 * reasoning models (o-series, gpt-5+) reject it entirely.
 */
export function supportsTemperature(provider: AIProvider, model: string): boolean {
  const id = model.toLowerCase();
  if (provider === "anthropic") {
    return LEGACY_CLAUDE.test(id) || /^claude-(opus|sonnet|haiku)-4(-[0-6])?(-\d{8})?$/.test(id);
  }
  return /^(gpt-4|gpt-3\.5|chatgpt-4o)/.test(id);
}

/**
 * Effort is accepted by Claude Opus 4.5+ and Sonnet 4.6+ (`output_config.effort`) and by OpenAI
 * reasoning models (`reasoning.effort`). Older models reject it, so it is dropped for them.
 */
export function supportsEffort(provider: AIProvider, model: string): boolean {
  const id = model.toLowerCase();
  if (provider === "openai") return /^(o\d|gpt-[5-9])/.test(id);
  if (LEGACY_CLAUDE.test(id) || id.startsWith("claude-haiku")) return false;
  if (/^claude-opus-4(-[0-4])?(-\d{8})?$/.test(id)) return false;
  if (/^claude-sonnet-4(-[0-5])?(-\d{8})?$/.test(id)) return false;
  return id.startsWith("claude-");
}
