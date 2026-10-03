import { describe, expect, it } from "vitest";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import { TASK_KINDS } from "../models";
import { PROMPT_VERSION, TASK_SCHEMAS, buildPrompt, outputCacheKey } from "../prompts";
import { TASK_PROMPTS } from "../prompts/tasks";
import { toProviderJsonSchema } from "../schema";

const ctx = buildContext({ papers: [paper({ id: "a" })], chunks: [chunk({ paperId: "a", index: 0 })], maxTokens: 2000 });

describe("prompts", () => {
  it("has a system prompt for every generation task", () => {
    for (const task of TASK_KINDS.filter((t) => t !== "embed")) {
      expect(TASK_PROMPTS[task as Exclude<typeof task, "embed">].length).toBeGreaterThan(50);
    }
  });

  it("grounded prompts enforce sources, labels, missing-field wording and British English", () => {
    const system = TASK_PROMPTS["lit-review"];
    expect(system).toMatch(/only from the sources/);
    expect(system).toMatch(/\[P2:c4 p\.3\]/);
    expect(system).toMatch(/Not reported in the source\./);
    expect(system).toMatch(/British English/);
    expect(system).toMatch(/agreement/i);
    expect(system).toMatch(/disagreement/i);
    expect(system).toMatch(/Research gaps/);
  });

  it("every grounded task asks for neutral, self-free academic prose", () => {
    for (const task of ["lit-review", "background", "qa", "paper-summary-basic", "paper-summary-detailed", "paper-summary-academic"] as const) {
      const system = TASK_PROMPTS[task];
      expect(system).toMatch(/neutral academic document/);
      expect(system).toMatch(/do not mention being an AI, a language model, an assistant/);
    }
  });

  it("every grounded task requires LaTeX mathematics and grounded calculations", () => {
    for (const task of ["lit-review", "background", "qa", "paper-summary-basic", "paper-summary-detailed", "paper-summary-academic", "results-interpretation"] as const) {
      const system = TASK_PROMPTS[task];
      expect(system).toContain("$...$ for inline mathematics");
      expect(system).toContain("$$...$$");
      expect(system).toMatch(/\\begin\{aligned\}/);
      expect(system).toMatch(/\\tag\{1\}/);
      expect(system).toMatch(/step by step/);
      expect(system).toMatch(/never invent, estimate or round values/);
      expect(system).toMatch(/Markdown table/);
      expect(system).toMatch(/only from the sources/);
    }
    expect(TASK_PROMPTS["paper-summary-detailed"]).toMatch(/keyStatistics:.*inline LaTeX/);
  });

  it("allows LaTeX in structured key statistics", () => {
    const json = JSON.stringify(toProviderJsonSchema(TASK_SCHEMAS["paper-summary-detailed"]!.schema));
    expect(json).toContain("inline LaTeX");
  });

  it("builds a prompt with the cacheable sources block separate from the request", () => {
    const built = buildPrompt("qa", { context: ctx, question: "Does phonics help?" });
    expect(built.context).toBe(ctx.text);
    expect(built.messages.at(-1)).toEqual({ role: "user", content: "<question>\nDoes phonics help?\n</question>" });
    expect(built.system).not.toContain("Does phonics help?");
    expect(built.promptVersion).toBe(PROMPT_VERSION);
  });

  it("requires sources for grounded tasks but not for helpers", () => {
    expect(() => buildPrompt("background", { topic: "phonics" })).toThrow(/sources/);
    expect(buildPrompt("query-rewrite", { topic: "phonics" }).schema?.name).toBe("query_rewrite");
  });

  it("every structured schema converts to a strict provider schema", () => {
    for (const entry of Object.values(TASK_SCHEMAS)) {
      const json = toProviderJsonSchema(entry!.schema);
      expect(json.type).toBe("object");
      expect(json.additionalProperties).toBe(false);
      expect(JSON.stringify(json)).not.toContain("$schema");
    }
  });

  it("cache keys include the prompt version and are order-independent", () => {
    const a = outputCacheKey({ task: "paper-summary-detailed", model: "m", paperIds: ["b", "a"] });
    const b = outputCacheKey({ task: "paper-summary-detailed", model: "m", paperIds: ["a", "b"] });
    expect(a).toBe(b);
    expect(a).toContain(PROMPT_VERSION);
  });
});
