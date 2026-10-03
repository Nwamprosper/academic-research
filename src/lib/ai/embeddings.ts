import "server-only";
import { AIOutputError, toProviderError, type AIError } from "./errors";
import { embeddingDimensions, resolveRoute } from "./models";
import { getOpenAIClient } from "./providers/openai";
import { estimateTokens } from "@/lib/rag/tokens";

/** OpenAI limits: 2048 inputs and 300k tokens per request, 8192 tokens per input. */
export const EMBEDDING_LIMITS = {
  maxInputsPerRequest: 2048,
  maxTokensPerRequest: 300_000,
  maxTokensPerInput: 8_192,
} as const;

export type EmbedBatchFn = (args: { model: string; dimensions: number; input: string[] }) => Promise<{
  vectors: number[][];
  totalTokens: number;
}>;

export type EmbedOptions = {
  /** Inputs per request (default 256; capped at the API limit). */
  batchSize?: number;
  /** Estimated tokens per request (default 200k, kept below the API limit). */
  maxBatchTokens?: number;
  concurrency?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  signal?: AbortSignal;
  /** Test seam: replaces the OpenAI call. */
  embedBatch?: EmbedBatchFn;
  sleep?: (ms: number) => Promise<void>;
};

export type EmbedResult = {
  model: string;
  dimensions: number;
  vectors: number[][];
  totalTokens: number;
};

function prepareInput(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const maxChars = (EMBEDDING_LIMITS.maxTokensPerInput - 192) * 3;
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars) : cleaned || " ";
}

/** Splits inputs into request-sized groups by count and estimated tokens, preserving order. */
export function planBatches(inputs: string[], batchSize: number, maxBatchTokens: number): number[][] {
  const batches: number[][] = [];
  let current: number[] = [];
  let tokens = 0;
  inputs.forEach((text, index) => {
    const cost = estimateTokens(text);
    if (current.length && (current.length >= batchSize || tokens + cost > maxBatchTokens)) {
      batches.push(current);
      current = [];
      tokens = 0;
    }
    current.push(index);
    tokens += cost;
  });
  if (current.length) batches.push(current);
  return batches;
}

const defaultEmbedBatch: EmbedBatchFn = async ({ model, dimensions, input }) => {
  const response = await getOpenAIClient().embeddings.create(
    { model, input, dimensions, encoding_format: "float" },
    { maxRetries: 0 },
  );
  const vectors = [...response.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  return { vectors, totalTokens: response.usage?.total_tokens ?? 0 };
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { maxRetries: number; baseDelayMs: number; sleep: (ms: number) => Promise<void>; signal?: AbortSignal },
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const wrapped: AIError = toProviderError("openai", error);
      const retryable = "retryable" in wrapped && wrapped.retryable === true;
      if (!retryable || attempt >= opts.maxRetries || opts.signal?.aborted) throw wrapped;
      const delay = opts.baseDelayMs * 2 ** attempt * (0.75 + Math.random() * 0.5);
      await opts.sleep(Math.min(delay, 30_000));
    }
  }
}

/** Embeds texts in order. Throws `AIConfigError` if `OPENAI_API_KEY` is missing. */
export async function embedTexts(texts: string[], options: EmbedOptions = {}): Promise<EmbedResult> {
  const { model } = resolveRoute("embed");
  const dimensions = embeddingDimensions();
  if (texts.length === 0) return { model, dimensions, vectors: [], totalTokens: 0 };

  const inputs = texts.map(prepareInput);
  const batchSize = Math.min(Math.max(1, options.batchSize ?? 256), EMBEDDING_LIMITS.maxInputsPerRequest);
  const maxBatchTokens = Math.min(options.maxBatchTokens ?? 200_000, EMBEDDING_LIMITS.maxTokensPerRequest);
  const embedBatch = options.embedBatch ?? defaultEmbedBatch;
  const retry = {
    maxRetries: options.maxRetries ?? 4,
    baseDelayMs: options.baseDelayMs ?? 500,
    sleep: options.sleep ?? defaultSleep,
    signal: options.signal,
  };

  const batches = planBatches(inputs, batchSize, maxBatchTokens);
  const vectors: number[][] = new Array(inputs.length);
  let totalTokens = 0;
  let next = 0;

  async function worker() {
    while (next < batches.length) {
      const indices = batches[next++];
      const input = indices.map((i) => inputs[i]);
      const out = await withRetry(() => embedBatch({ model, dimensions, input }), retry);
      if (out.vectors.length !== input.length) {
        throw new AIOutputError("schema_mismatch", "Embedding count does not match input count.");
      }
      out.vectors.forEach((vector, j) => {
        if (vector.length !== dimensions) {
          throw new AIOutputError(
            "schema_mismatch",
            `Embedding has ${vector.length} dimensions; expected ${dimensions}.`,
          );
        }
        vectors[indices[j]] = vector;
      });
      totalTokens += out.totalTokens;
    }
  }

  const concurrency = Math.max(1, Math.min(options.concurrency ?? 2, batches.length));
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { model, dimensions, vectors, totalTokens };
}

export async function embedQuery(text: string, options: EmbedOptions = {}): Promise<number[]> {
  const { vectors } = await embedTexts([text], options);
  return vectors[0];
}

/** pgvector literal for raw SQL parameters, e.g. `$1::vector`. */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}
