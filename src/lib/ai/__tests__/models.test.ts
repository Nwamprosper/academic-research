import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MODELS,
  TASK_KINDS,
  TASK_ROUTES,
  embeddingDimensions,
  resolveRoute,
  supportsReasoningEffort,
  supportsTemperature,
} from "../models";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("task routing", () => {
  it("routes every task", () => {
    for (const task of TASK_KINDS) expect(TASK_ROUTES[task]).toBeDefined();
  });

  it.each([
    ["lit-review", "opus"],
    ["background", "opus"],
    ["discussion", "opus"],
    ["results-interpretation", "opus"],
    ["gap-analysis", "opus"],
    ["paper-summary-detailed", "sonnet"],
    ["paper-summary-academic", "sonnet"],
    ["extract-fields", "sonnet"],
    ["qa", "sonnet"],
    ["validate-citations", "sonnet"],
    ["edit", "sonnet"],
    ["paper-summary-basic", "openai-light"],
    ["query-rewrite", "openai-light"],
    ["topic-label", "openai-light"],
    ["embed", "openai-embedding"],
  ] as const)("%s -> %s", (task, tier) => {
    const route = resolveRoute(task);
    expect(route.tier).toBe(tier);
    expect(route.provider).toBe(tier.startsWith("openai") ? "openai" : "anthropic");
  });

  it("uses defaults, and env overrides at call time", () => {
    vi.stubEnv("ANTHROPIC_MODEL_OPUS", "");
    expect(resolveRoute("lit-review").model).toBe(DEFAULT_MODELS.opus);
    vi.stubEnv("ANTHROPIC_MODEL_OPUS", "  claude-opus-custom ");
    expect(resolveRoute("lit-review").model).toBe("claude-opus-custom");
    vi.stubEnv("OPENAI_MODEL", "gpt-cheap");
    expect(resolveRoute("query-rewrite").model).toBe("gpt-cheap");
    vi.stubEnv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-large");
    expect(resolveRoute("embed").model).toBe("text-embedding-3-large");
  });

  it("reads embedding dimensions with a safe default", () => {
    vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "");
    expect(embeddingDimensions()).toBe(1536);
    vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "512");
    expect(embeddingDimensions()).toBe(512);
    vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "abc");
    expect(embeddingDimensions()).toBe(1536);
  });
});

describe("sampling parameter support", () => {
  it.each([
    ["anthropic", "claude-opus-5-5", false],
    ["anthropic", "claude-sonnet-5-5", false],
    ["anthropic", "claude-opus-4-7", false],
    ["anthropic", "claude-opus-4-6", true],
    ["anthropic", "claude-sonnet-4-5-20250929", true],
    ["anthropic", "claude-haiku-4-5", true],
    ["openai", "gpt-5.4-mini", false],
    ["openai", "o4-mini", false],
    ["openai", "gpt-4.1-mini", true],
  ] as const)("temperature %s %s -> %s", (provider, model, expected) => {
    expect(supportsTemperature(provider, model)).toBe(expected);
  });

  it("sends reasoning effort only to OpenAI reasoning models", () => {
    expect(supportsReasoningEffort("openai", "gpt-5.4-mini")).toBe(true);
    expect(supportsReasoningEffort("openai", "gpt-4.1-mini")).toBe(false);
    expect(supportsReasoningEffort("anthropic", "claude-opus-5-5")).toBe(false);
  });
});
