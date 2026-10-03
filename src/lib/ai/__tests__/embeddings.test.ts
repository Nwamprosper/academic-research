import { afterEach, describe, expect, it, vi } from "vitest";
import { AIConfigError, AIOutputError } from "../errors";
import { embedTexts, planBatches, toVectorLiteral, type EmbedBatchFn } from "../embeddings";

afterEach(() => {
  vi.unstubAllEnvs();
});

const vectorFor = (dims: number) => (text: string) => Array.from({ length: dims }, (_, i) => (text.length + i) / 1000);

describe("planBatches", () => {
  it("splits by count and by estimated tokens, preserving order", () => {
    expect(planBatches(["a", "b", "c", "d", "e"], 2, 1000)).toEqual([[0, 1], [2, 3], [4]]);
    const big = "x".repeat(400);
    expect(planBatches([big, big, big], 10, 250)).toEqual([[0, 1], [2]]);
  });
});

describe("embedTexts", () => {
  it("batches, keeps input order, and reports usage", async () => {
    vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "4");
    const embedBatch: EmbedBatchFn = vi.fn(async ({ input, dimensions, model }) => {
      expect(model).toBe("text-embedding-3-small");
      return { vectors: input.map(vectorFor(dimensions)), totalTokens: input.length };
    });
    const texts = ["one", "two two", "three three three", "four", "five"];
    const out = await embedTexts(texts, { embedBatch, batchSize: 2, concurrency: 3 });
    expect(embedBatch).toHaveBeenCalledTimes(3);
    expect(out.vectors).toEqual(texts.map(vectorFor(4)));
    expect(out).toMatchObject({ dimensions: 4, totalTokens: 5 });
  });

  it("retries retryable errors with backoff, then succeeds", async () => {
    vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "2");
    let calls = 0;
    const embedBatch: EmbedBatchFn = async ({ input }) => {
      calls++;
      if (calls < 3) throw Object.assign(new Error("rate limited"), { status: 429 });
      return { vectors: input.map(vectorFor(2)), totalTokens: 1 };
    };
    const sleep = vi.fn(async () => {});
    const out = await embedTexts(["a"], { embedBatch, sleep, baseDelayMs: 100 });
    expect(out.vectors).toHaveLength(1);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("does not retry client errors", async () => {
    const embedBatch = vi.fn(async () => {
      throw Object.assign(new Error("bad request"), { status: 400 });
    });
    await expect(embedTexts(["a"], { embedBatch, sleep: async () => {} })).rejects.toMatchObject({ status: 400, retryable: false });
    expect(embedBatch).toHaveBeenCalledTimes(1);
  });

  it("rejects vectors with the wrong dimension", async () => {
    vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "3");
    const embedBatch: EmbedBatchFn = async ({ input }) => ({ vectors: input.map(() => [1, 2]), totalTokens: 0 });
    await expect(embedTexts(["a"], { embedBatch })).rejects.toBeInstanceOf(AIOutputError);
  });

  it("returns early for no input and needs a key only for real calls", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect((await embedTexts([])).vectors).toEqual([]);
    await expect(embedTexts(["a"], { maxRetries: 0 })).rejects.toBeInstanceOf(AIConfigError);
  });

  it("formats pgvector literals", () => {
    expect(toVectorLiteral([0.1, -2, 3])).toBe("[0.1,-2,3]");
  });
});
