import "server-only";
import type { AIProvider } from "./errors";

/**
 * Every AI call names a task, never a model id. Change routing here only.
 *
 * - opus: accuracy-critical synthesis and interpretation.
 * - sonnet: other accuracy-sensitive work (structured summaries, extraction, Q&A, checks, edits).
 * - openai-light: low-cost, low-stakes helpers.
 * - openai-embedding: vectors for the search index.
 */
export const TASK_KINDS = [
  "paper-summary-basic",
  "paper-summary-detailed",
  "paper-summary-academic",
  "extract-fields",
  "qa",
  "edit",
  "validate-citations",
  "lit-review",
  "background",
  "discussion",
  "results-interpretation",
  "gap-analysis",
  "query-rewrite",
  "topic-label",
  "embed",
] as const;

export type TaskKind = (typeof TASK_KINDS)[number];
export type GenerationTask = Exclude<TaskKind, "embed">;
export type ModelTier = "opus" | "sonnet" | "openai-light" | "openai-embedding";
export type Effort = "low" | "medium" | "high";

export type TaskRoute = {
  provider: AIProvider;
  tier: ModelTier;
  /** Output token cap (`max_tokens` / `max_output_tokens`). */
  maxTokens: number;
  /** Sent only to models that still accept it; see `supportsTemperature`. */
  temperature: number;
  /** Reasoning effort. Omitted for Anthropic unless set (the API default is high). */
  effort?: Effort;
  /** Budget for the retrieved-sources block in the prompt. */
  contextTokens: number;
};

export const DEFAULT_MODELS: Record<ModelTier, string> = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  "openai-light": "gpt-5.4-mini",
  "openai-embedding": "text-embedding-3-small",
};

export const MODEL_ENV: Record<ModelTier, string> = {
  opus: "ANTHROPIC_MODEL_OPUS",
  sonnet: "ANTHROPIC_MODEL_SONNET",
  "openai-light": "OPENAI_MODEL",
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

const sonnet = (maxTokens: number, contextTokens: number, temperature = 0.2): TaskRoute => ({
  provider: "anthropic",
  tier: "sonnet",
  maxTokens,
  temperature,
  contextTokens,
});

const light = (maxTokens: number, contextTokens: number, temperature = 0.2): TaskRoute => ({
  provider: "openai",
  tier: "openai-light",
  maxTokens,
  temperature,
  effort: "low",
  contextTokens,
});

export const TASK_ROUTES: Record<TaskKind, TaskRoute> = {
  "paper-summary-basic": light(800, 12_000),
  "paper-summary-detailed": sonnet(4_000, 40_000),
  "paper-summary-academic": sonnet(4_000, 40_000),
  "extract-fields": sonnet(3_000, 40_000, 0),
  qa: sonnet(2_000, 16_000),
  edit: sonnet(6_000, 24_000, 0.3),
  "validate-citations": sonnet(3_000, 24_000, 0),
  "lit-review": opus(10_000, 80_000),
  background: opus(6_000, 60_000),
  discussion: opus(8_000, 60_000),
  "results-interpretation": opus(6_000, 40_000),
  "gap-analysis": opus(5_000, 60_000),
  "query-rewrite": light(400, 1_000),
  "topic-label": light(100, 2_000, 0),
  embed: { provider: "openai", tier: "openai-embedding", maxTokens: 0, temperature: 0, contextTokens: 0 },
};

export type ResolvedRoute = TaskRoute & { task: TaskKind; model: string };

function envValue(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function modelForTier(tier: ModelTier): string {
  return envValue(MODEL_ENV[tier]) ?? DEFAULT_MODELS[tier];
}

/** Route + model id for a task, with env overrides applied at call time. */
export function resolveRoute(task: TaskKind): ResolvedRoute {
  const route = TASK_ROUTES[task];
  if (!route) throw new Error(`Unknown AI task: ${String(task)}`);
  return { ...route, task, model: modelForTier(route.tier) };
}

export function embeddingDimensions(): number {
  const raw = envValue("OPENAI_EMBEDDING_DIMENSIONS");
  if (!raw) return DEFAULT_EMBEDDING_DIMENSIONS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_EMBEDDING_DIMENSIONS;
}

/**
 * Claude models released after Opus 4.6 reject any temperature other than 1, and OpenAI
 * reasoning models (o-series, gpt-5+) reject it entirely.
 */
export function supportsTemperature(provider: AIProvider, model: string): boolean {
  const id = model.toLowerCase();
  if (provider === "anthropic") {
    return /^claude-(3|instant|2)/.test(id) || /^claude-(opus|sonnet|haiku)-4(-[0-6])?(-\d{8})?$/.test(id);
  }
  return /^(gpt-4|gpt-3\.5|chatgpt-4o)/.test(id);
}

/** OpenAI reasoning models accept `reasoning.effort`; older chat models do not. */
export function supportsReasoningEffort(provider: AIProvider, model: string): boolean {
  if (provider !== "openai") return false;
  return /^(o\d|gpt-[5-9])/.test(model.toLowerCase());
}
