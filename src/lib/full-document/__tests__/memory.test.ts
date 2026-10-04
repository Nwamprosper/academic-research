import { describe, expect, it } from "vitest";
import { emptyMemory, memoryBlock, mergeMemory, parseMemoryOutput, readMemory, seedMemory } from "../memory";

describe("project memory", () => {
  it("merges cumulatively without duplicates and keeps the first aim", () => {
    const first = mergeMemory(emptyMemory(), { aim: "Assess microfinance in Lagos", objectives: ["Measure access to credit"], key_terms: ["Microfinance"] });
    const second = mergeMemory(first, { aim: "Something else", objectives: ["measure access to credit.", "Rank barriers"], key_terms: ["microfinance", "SMEs"] });
    expect(second.aim).toBe("Assess microfinance in Lagos");
    expect(second.objectives).toEqual(["Measure access to credit", "Rank barriers"]);
    expect(second.key_terms).toEqual(["Microfinance", "SMEs"]);
  });

  it("parses the extractor's JSON tolerantly, trimming lists and dropping unknown keys", () => {
    const text = "```json\n" + JSON.stringify({ aim: "A", objectives: Array.from({ length: 30 }, (_, i) => `O${i}`), surprise: 1, hypotheses: "not a list" }) + "\n```";
    expect(parseMemoryOutput(text)).toBeNull();
    const ok = parseMemoryOutput(`Here: ${JSON.stringify({ aim: "A", objectives: Array.from({ length: 30 }, (_, i) => `O${i}`), surprise: 1 })}`);
    expect(ok?.aim).toBe("A");
    expect(ok?.objectives).toHaveLength(15);
    expect(ok).not.toHaveProperty("surprise");
    expect(parseMemoryOutput("no json")).toBeNull();
  });

  it("reads stored memory of any shape and seeds from the setup", () => {
    expect(readMemory(null)).toEqual(emptyMemory());
    expect(readMemory({ aim: "X", objectives: ["a", 3, "a"] }).objectives).toEqual(["a"]);
    const seeded = seedMemory({ studyType: "qualitative", researchQuestions: ["Why?"], hypotheses: [] });
    expect(seeded.study_type).toBe("qualitative");
    expect(seeded.research_questions).toEqual(["Why?"]);
    expect(memoryBlock(seeded)).toContain("research_questions:\n  - Why?");
    expect(memoryBlock(emptyMemory())).toBe("(nothing recorded yet)");
  });
});
