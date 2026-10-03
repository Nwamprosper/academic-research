import type { z } from "zod";
import type { AIProvider } from "./errors";
import type { Effort, GenerationTask } from "./models";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  /** Prompt tokens served from the provider cache. */
  cacheReadTokens: number;
  /** Prompt tokens written to the cache (Anthropic only). */
  cacheWriteTokens: number;
};

export type OutputSchema<T> = {
  /** a-z, A-Z, 0-9, `_` or `-`, max 64 chars (OpenAI constraint). */
  name: string;
  description?: string;
  schema: z.ZodType<T>;
};

export type GenerateInput<T = unknown> = {
  task: GenerationTask;
  /** Static instructions. Cached by Anthropic, so keep per-request data out of it. */
  system: string;
  /**
   * Long, reusable source block (retrieved chunks + paper metadata). Sent before `messages`
   * and marked for prompt caching.
   */
  context?: string;
  messages: ChatMessage[];
  schema?: OutputSchema<T>;
  signal?: AbortSignal;
  /** Optional per-call override of the routed output token cap (never raises above 2x the route). */
  maxTokens?: number;
};

export type GenerateResult<T = unknown> = {
  task: GenerationTask;
  provider: AIProvider;
  model: string;
  text: string;
  /** Present when `schema` was given; already validated. */
  data: T | undefined;
  usage: TokenUsage;
  stopReason: string | null;
  latencyMs: number;
};

export type GenerationStream<T = unknown> = AsyncIterable<string> & {
  /** Resolves after the stream finishes (iterated or not). Rejects with an `AIError`. */
  result: Promise<GenerateResult<T>>;
  /** UTF-8 text stream for a route handler `Response`. */
  toReadableStream(): ReadableStream<Uint8Array>;
};

/** Normalised request handed to a provider adapter. */
export type ProviderRequest = {
  model: string;
  system: string;
  context?: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  effort?: Effort;
  jsonSchema?: { name: string; description?: string; schema: Record<string, unknown> };
  signal?: AbortSignal;
};

export type ProviderFinal = {
  text: string;
  model: string;
  usage: TokenUsage;
  stopReason: string | null;
  truncated: boolean;
  refused: boolean;
};

export type ProviderEvent = { type: "delta"; text: string } | { type: "final"; final: ProviderFinal };

export type ProviderAdapter = {
  provider: AIProvider;
  stream(request: ProviderRequest): AsyncIterable<ProviderEvent>;
};

export const EMPTY_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
