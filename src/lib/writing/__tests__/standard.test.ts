import { describe, expect, it } from "vitest";
import { TASK_PROMPTS } from "@/lib/ai/prompts/tasks";
import { WRITING_STANDARD } from "@/lib/ai/prompts/shared";
import { fullSystemPrompt } from "@/lib/full-document/prompts";

const documentTasks = ["lit-review", "background", "discussion", "results-interpretation", "gap-analysis", "it-report", "edit", "full-chapter", "full-chapter-sonnet", "full-abstract"] as const;

describe("writing standard", () => {
  it("is in every document-writing prompt, and not in summaries or Q&A", () => {
    for (const task of documentTasks) expect(TASK_PROMPTS[task], task).toContain(WRITING_STANDARD);
    for (const task of ["paper-summary-basic", "qa", "extract-fields"] as const) expect(TASK_PROMPTS[task], task).not.toContain(WRITING_STANDARD);
  });

  it("comes before the school's chapter instructions, so a school cannot weaken it", () => {
    for (const school of [null, "unizik"]) {
      const p = fullSystemPrompt("full-chapter", school);
      expect(p.indexOf(WRITING_STANDARD)).toBeGreaterThan(-1);
      expect(p.indexOf(WRITING_STANDARD)).toBeLessThan(p.indexOf("Task: one chapter"));
    }
  });

  it("no longer tells the model to describe the material it was handed", () => {
    for (const task of documentTasks) {
      expect(TASK_PROMPTS[task], task).not.toMatch(/note any abstract-only|supplied sources|only from the sources supplied/i);
    }
  });
});
