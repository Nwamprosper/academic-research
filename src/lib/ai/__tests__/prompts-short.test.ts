import { describe, expect, it } from "vitest";
import { buildContext } from "@/lib/rag/context";
import { buildPrompt } from "../prompts";

const context = buildContext({ papers: [], chunks: [], maxTokens: 1000 });

describe("short literature review", () => {
  it("asks for about 1,200 words only when short", () => {
    const short = buildPrompt("lit-review", { context, topic: "Malaria", short: true });
    const full = buildPrompt("lit-review", { context, topic: "Malaria" });
    expect(short.messages.at(-1)?.content).toContain("about 1,200 words");
    expect(full.messages.at(-1)?.content).not.toContain("1,200");
  });
});
