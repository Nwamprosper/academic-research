import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MODELS,
  TASK_KINDS,
  TASK_ROUTES,
  embeddingDimensions,
  embeddingsEnabled,
  resolveRoute,
  supportsEffort,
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
    ["results-interpretation", "opus"],
    ["gap-analysis", "opus"],
    ["full-abstract", "opus"],
    ["lit-review", "sonnet"],
    ["background", "sonnet"],
    ["discussion", "sonnet"],
    ["full-chapter", "sonnet"],
    ["full-chapter-sonnet", "sonnet"],
    ["presentation", "sonnet"],
    ["paper-summary-detailed", "sonnet"],
    ["paper-summary-academic", "sonnet"],
    ["extract-fields", "sonnet"],
    ["format-guide", "sonnet"],
    ["qa", "sonnet"],
    ["edit", "sonnet"],
    ["validate-citations", "sonnet"],
    ["image-read", "sonnet"],
    ["it-report", "sonnet"],
    ["paper-summary-basic", "haiku"],
    ["query-rewrite", "haiku"],
    ["topic-label", "haiku"],
    ["full-prelims", "haiku"],
    ["full-memory", "haiku"],
  ] as const)("%s -> %s", (task, tier) => {
    const route = resolveRoute(task);
    expect(route.tier).toBe(tier);
    expect(route.provider).toBe("anthropic");
  });

  it("sends no drafting task to OpenAI; only the optional embedding capability uses it", () => {
    const openai = TASK_KINDS.filter((task) => TASK_ROUTES[task].provider === "openai");
    expect(openai).toEqual(["embed"]);
    expect(TASK_ROUTES.embed.tier).toBe("openai-embedding");
  });

  it("keeps the Haiku helpers small and sends them no effort", () => {
    expect(TASK_ROUTES["paper-summary-basic"]).toMatchObject({ maxTokens: 900, contextTokens: 12_000 });
    expect(TASK_ROUTES["query-rewrite"].maxTokens).toBeLessThanOrEqual(300);
    expect(TASK_ROUTES["topic-label"].maxTokens).toBeLessThanOrEqual(100);
    for (const task of TASK_KINDS) if (TASK_ROUTES[task].tier === "haiku") expect(TASK_ROUTES[task].effort).toBeUndefined();
    expect(TASK_ROUTES["lit-review"].effort).toBeUndefined();
  });

  it("uses defaults, and env overrides at call time", () => {
    vi.stubEnv("ANTHROPIC_MODEL_OPUS", "");
    expect(resolveRoute("gap-analysis").model).toBe(DEFAULT_MODELS.opus);
    vi.stubEnv("ANTHROPIC_MODEL_OPUS", "  claude-opus-custom ");
    expect(resolveRoute("gap-analysis").model).toBe("claude-opus-custom");
    vi.stubEnv("ANTHROPIC_MODEL_SONNET", "claude-sonnet-custom");
    expect(resolveRoute("lit-review").model).toBe("claude-sonnet-custom");
    vi.stubEnv("ANTHROPIC_MODEL_HAIKU", "");
    expect(resolveRoute("query-rewrite").model).toBe(DEFAULT_MODELS.haiku);
    vi.stubEnv("ANTHROPIC_MODEL_HAIKU", "claude-haiku-custom");
    expect(resolveRoute("query-rewrite").model).toBe("claude-haiku-custom");
    vi.stubEnv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-large");
    expect(resolveRoute("embed").model).toBe("text-embedding-3-large");
  });

  it("ignores an override that is not a model id (e.g. a key pasted into the wrong variable)", () => {
    vi.stubEnv("ANTHROPIC_MODEL_SONNET", `sk-ant-${"x".repeat(90)}`);
    expect(resolveRoute("qa").model).toBe(DEFAULT_MODELS.sonnet);
    vi.stubEnv("ANTHROPIC_MODEL_OPUS", "claude opus");
    expect(resolveRoute("gap-analysis").model).toBe(DEFAULT_MODELS.opus);
  });

  it("enables embeddings only when the OpenAI key is set", () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(embeddingsEnabled()).toBe(false);
    vi.stubEnv("OPENAI_API_KEY", "  ");
    expect(embeddingsEnabled()).toBe(false);
    vi.stubEnv("OPENAI_API_KEY", "set");
    expect(embeddingsEnabled()).toBe(true);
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

  it.each([
    ["anthropic", "claude-opus-5-5", true],
    ["anthropic", "claude-sonnet-5-5", true],
    ["anthropic", "claude-opus-4-5", true],
    ["anthropic", "claude-sonnet-4-6", true],
    ["anthropic", "claude-opus-4-1-20250805", false],
    ["anthropic", "claude-sonnet-4-5-20250929", false],
    ["anthropic", "claude-haiku-4-5", false],
    ["anthropic", "claude-3-7-sonnet-latest", false],
    ["openai", "gpt-5.4-mini", true],
    ["openai", "gpt-4.1-mini", false],
  ] as const)("effort %s %s -> %s", (provider, model, expected) => {
    expect(supportsEffort(provider, model)).toBe(expected);
  });
});
