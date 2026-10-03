import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AIConfigError, AIOutputError, AIProviderError } from "../errors";
import { buildProviderRequest, generate } from "../generate";
import { buildAnthropicParams } from "../providers/anthropic";
import { buildOpenAIParams } from "../providers/openai";
import { toProviderJsonSchema } from "../schema";
import type { ProviderAdapter, ProviderFinal, ProviderRequest } from "../types";

const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 80, cacheWriteTokens: 0 };

function fakeAdapter(provider: "anthropic" | "openai", deltas: string[], final: Partial<ProviderFinal> = {}) {
  const calls: ProviderRequest[] = [];
  const adapter: ProviderAdapter = {
    provider,
    async *stream(request) {
      calls.push(request);
      for (const text of deltas) yield { type: "delta", text };
      yield {
        type: "final",
        final: {
          text: deltas.join(""),
          model: request.model,
          usage,
          stopReason: "end_turn",
          truncated: false,
          refused: false,
          ...final,
        },
      };
    },
  };
  return { adapter, calls };
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("generate", () => {
  it("routes the task to the right provider and returns text, usage and model", async () => {
    const anthropic = fakeAdapter("anthropic", ["Hello ", "world [P1:c0]."]);
    const result = await generate(
      { task: "lit-review", system: "sys", context: "<sources/>", messages: [{ role: "user", content: "go" }] },
      { adapters: { anthropic: anthropic.adapter } },
    );
    expect(result).toMatchObject({
      task: "lit-review",
      provider: "anthropic",
      model: "claude-opus-5-5",
      text: "Hello world [P1:c0].",
      data: undefined,
      usage,
    });
    expect(anthropic.calls[0]).toMatchObject({ model: "claude-opus-5-5", maxTokens: 10_000, context: "<sources/>" });
    expect(anthropic.calls[0].temperature).toBeUndefined();
  });

  it("streams text deltas and resolves the final result", async () => {
    const anthropic = fakeAdapter("anthropic", ["a", "b", "c"]);
    const stream = generate(
      { task: "paper-summary-basic", system: "s", messages: [{ role: "user", content: "x" }], stream: true },
      { adapters: { anthropic: anthropic.adapter } },
    );
    const seen: string[] = [];
    for await (const delta of stream) seen.push(delta);
    expect(seen).toEqual(["a", "b", "c"]);
    const result = await stream.result;
    expect(result).toMatchObject({ provider: "anthropic", model: "claude-sonnet-5-5", text: "abc" });
    expect(anthropic.calls[0]).toMatchObject({ effort: "low", temperature: undefined, maxTokens: 900 });
  });

  it("drops effort for models that do not accept it", () => {
    vi.stubEnv("ANTHROPIC_MODEL_SONNET", "claude-sonnet-4-5-20250929");
    const { request } = buildProviderRequest({ task: "paper-summary-basic", system: "s", messages: [] });
    expect(request).toMatchObject({ model: "claude-sonnet-4-5-20250929", effort: undefined, temperature: 0.2 });
  });

  it("exposes a ReadableStream for route handlers", async () => {
    const anthropic = fakeAdapter("anthropic", ["x", "y"]);
    const stream = generate(
      { task: "topic-label", system: "s", messages: [{ role: "user", content: "t" }], stream: true },
      { adapters: { anthropic: anthropic.adapter } },
    );
    expect(await new Response(stream.toReadableStream()).text()).toBe("xy");
  });

  it("validates structured output with the schema and passes a strict JSON schema", async () => {
    const schema = z.object({ label: z.string().min(1), tags: z.array(z.string()) });
    const anthropic = fakeAdapter("anthropic", ['{"label":"Phonics",', '"tags":["reading"]}']);
    const result = await generate(
      { task: "extract-fields", system: "s", messages: [{ role: "user", content: "x" }], schema: { name: "t", schema } },
      { adapters: { anthropic: anthropic.adapter } },
    );
    expect(result.data).toEqual({ label: "Phonics", tags: ["reading"] });
    expect(anthropic.calls[0].jsonSchema?.schema).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["label", "tags"],
    });
  });

  it("rejects output that does not match the schema", async () => {
    const schema = z.object({ label: z.string() });
    const anthropic = fakeAdapter("anthropic", ['{"nope":1}']);
    await expect(
      generate(
        { task: "extract-fields", system: "s", messages: [{ role: "user", content: "x" }], schema: { name: "t", schema } },
        { adapters: { anthropic: anthropic.adapter } },
      ),
    ).rejects.toMatchObject({ reason: "schema_mismatch" });
  });

  it("treats truncated structured output and refusals as output errors", async () => {
    const schema = z.object({ label: z.string() });
    const truncated = fakeAdapter("anthropic", ['{"label":'], { truncated: true, stopReason: "max_tokens" });
    await expect(
      generate(
        { task: "qa", system: "s", messages: [{ role: "user", content: "x" }], schema: { name: "t", schema } },
        { adapters: { anthropic: truncated.adapter } },
      ),
    ).rejects.toBeInstanceOf(AIOutputError);

    const refused = fakeAdapter("anthropic", ["no"], { refused: true });
    await expect(
      generate({ task: "qa", system: "s", messages: [{ role: "user", content: "x" }] }, { adapters: { anthropic: refused.adapter } }),
    ).rejects.toMatchObject({ reason: "refused" });
  });

  it("wraps provider failures without leaking details and surfaces them to stream consumers", async () => {
    const failing: ProviderAdapter = {
      provider: "anthropic",
      stream: () => ({
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            throw Object.assign(new Error("secret-bearing message"), { status: 529 });
          },
        }),
      }),
    };
    const stream = generate(
      { task: "qa", system: "s", messages: [{ role: "user", content: "x" }], stream: true },
      { adapters: { anthropic: failing } },
    );
    const consume = async () => {
      for await (const chunk of stream) void chunk;
    };
    await expect(consume()).rejects.toBeInstanceOf(AIProviderError);
    const error = await stream.result.catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 529, retryable: true, message: "anthropic request failed with status 529" });
  });

  it("fails with a typed config error only when a call is made without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    await expect(generate({ task: "qa", system: "s", messages: [{ role: "user", content: "x" }] })).rejects.toBeInstanceOf(
      AIConfigError,
    );
    await expect(
      generate({ task: "topic-label", system: "s", messages: [{ role: "user", content: "x" }] }),
    ).rejects.toMatchObject({ envVar: "ANTHROPIC_API_KEY" });
  });

  it("caps per-call maxTokens at twice the route", () => {
    const { request } = buildProviderRequest({ task: "qa", system: "s", messages: [], maxTokens: 1_000_000 });
    expect(request.maxTokens).toBe(4_000);
  });
});

describe("provider request shapes", () => {
  const base: ProviderRequest = {
    model: "m",
    system: "rules",
    context: "<sources>long</sources>",
    messages: [
      { role: "user", content: "question" },
      { role: "assistant", content: "answer" },
      { role: "user", content: "follow-up" },
    ],
    maxTokens: 500,
    jsonSchema: { name: "out", schema: toProviderJsonSchema(z.object({ a: z.string() })) },
  };

  it("Anthropic: caches system and context blocks, uses output_config for JSON and effort", () => {
    const params = buildAnthropicParams({ ...base, effort: "medium" });
    expect(params.system).toEqual([{ type: "text", text: "rules", cache_control: { type: "ephemeral" } }]);
    expect(params.messages[0]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "<sources>long</sources>", cache_control: { type: "ephemeral" } },
        { type: "text", text: "question" },
      ],
    });
    expect(params.messages).toHaveLength(3);
    expect(params.output_config).toMatchObject({ effort: "medium", format: { type: "json_schema" } });
    expect("temperature" in params).toBe(false);
  });

  it("OpenAI: instructions + context-first input, strict json_schema, no storage", () => {
    const params = buildOpenAIParams({ ...base, effort: "low" });
    expect(params).toMatchObject({
      model: "m",
      instructions: "rules",
      max_output_tokens: 500,
      store: false,
      stream: true,
      reasoning: { effort: "low" },
      text: { format: { type: "json_schema", name: "out", strict: true } },
    });
    expect(params.input).toEqual([
      { role: "user", content: "<sources>long</sources>\n\nquestion" },
      { role: "assistant", content: "answer" },
      { role: "user", content: "follow-up" },
    ]);
  });
});
