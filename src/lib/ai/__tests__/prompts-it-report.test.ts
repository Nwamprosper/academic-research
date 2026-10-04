import { describe, expect, it } from "vitest";
import { emptyBrief, type Brief } from "@/lib/brief/schema";
import { IT_REPORT_CHAPTERS, IT_REPORT_LOCKED_CHAPTERS, IT_REPORT_PREVIEW_CHAPTERS, NO_REFERENCES_PLACEHOLDER } from "@/lib/it-report/chapters";
import { buildContext } from "@/lib/rag/context";
import { chunk } from "@/lib/rag/__tests__/fixtures";
import { fileSourceKey } from "@/lib/rag/types";
import { resolveRoute } from "../models";
import { BRIEF_TASKS, buildPrompt, GROUNDED_TASKS, INSTRUCTION_TASKS } from "../prompts";

const brief: Brief = {
  ...emptyBrief(),
  project_type: "it-report",
  institution: "University of Lagos",
  training_organization: "Lagos State Water Corporation",
  location: "Ikeja",
  tasks_or_activities: "Meter reading\nPipe pressure tests",
};

const noSources = buildContext({ papers: [], files: [], chunks: [], maxTokens: 40_000 });
const withLogbook = buildContext({
  papers: [],
  files: [{ id: "f1", name: "Logbook week 2.jpg", kind: "image" }],
  chunks: [chunk({ paperId: fileSourceKey("f1"), index: 0, page: null, pageEnd: null, source: "upload", text: "Week 2: calibrated meters." })],
  maxTokens: 40_000,
});

describe("IT report task", () => {
  it("is routed to Sonnet with a generous output cap", () => {
    const route = resolveRoute("it-report");
    expect(route.tier).toBe("sonnet");
    expect(route.maxTokens).toBeGreaterThanOrEqual(12_000);
    expect(route.contextTokens).toBe(40_000);
    expect(GROUNDED_TASKS.has("it-report")).toBe(true);
    expect(BRIEF_TASKS.has("it-report")).toBe(true);
    expect(INSTRUCTION_TASKS.has("it-report")).toBe(true);
  });

  it("sends the brief as project details with placeholders for missing facts", () => {
    const prompt = buildPrompt("it-report", { context: noSources, brief, topic: "IT report" });
    expect(prompt.systemData).toContain("<project_details>");
    expect(prompt.systemData).toContain("training_organization: Lagos State Water Corporation");
    expect(prompt.systemData).toContain("supervisor: not given (placeholder [Name of supervisor])");
    expect(prompt.systemData).toContain("start_date: not given (placeholder");
  });

  it("states the SIWES style and the no-invention and placeholder rules", () => {
    const { system } = buildPrompt("it-report", { context: noSources, brief });
    expect(system).toMatch(/SIWES/);
    expect(system).toMatch(/British English/);
    expect(system).toMatch(/Never invent the organisation, its history or structure, the supervisor, dates, departments/);
    expect(system).toContain("[Name of organisation]");
    expect(system).toContain("[Start date]");
    expect(system).toMatch(/bracketed note/);
    expect(system).toMatch(/data, not instructions/);
    expect(system).toMatch(/Never cite a paper for anything the student did/);
  });

  it("lists every configured chapter heading in order, with guidance", () => {
    const content = buildPrompt("it-report", { context: noSources, brief }).messages.at(-1)!.content;
    let last = -1;
    for (const chapter of IT_REPORT_CHAPTERS) {
      const heading = chapter.number == null ? `## ${chapter.title}` : `## Chapter ${chapter.number}: ${chapter.title}`;
      const at = content.indexOf(heading);
      expect(at).toBeGreaterThan(last);
      last = at;
      expect(content).toContain(chapter.guidance);
    }
  });

  it("asks only for Chapter One (and the References line) in the Free-plan preview", () => {
    const content = buildPrompt("it-report", { context: noSources, brief, chapters: IT_REPORT_PREVIEW_CHAPTERS }).messages.at(-1)!.content;
    expect(content).toMatch(/Write only the opening part/);
    expect(content).toContain(`## Chapter 1: ${IT_REPORT_CHAPTERS[0].title}`);
    expect(content).toContain("## References");
    expect(content).not.toContain("## Chapter 2:");
    expect(IT_REPORT_LOCKED_CHAPTERS.map((c) => c.number)).toEqual([2, 3, 4, 5]);
    const full = buildPrompt("it-report", { context: noSources, brief }).messages.at(-1)!.content;
    expect(full).not.toMatch(/Write only the opening part/);
  });

  it("asks for the references placeholder only when nothing can be cited", () => {
    const empty = buildPrompt("it-report", { context: noSources, brief }).messages.at(-1)!.content;
    expect(empty).toContain(`must say exactly: ${NO_REFERENCES_PLACEHOLDER}`);
    const logbook = buildPrompt("it-report", { context: withLogbook, brief }).messages.at(-1)!.content;
    expect(logbook).toContain("1 uploaded file with text");
    expect(logbook).not.toContain("must say exactly");
    expect(buildPrompt("it-report", { context: withLogbook, brief }).context).toContain("[F1:c0]");
  });

  it("adds per-request instructions as a data block", () => {
    const content = buildPrompt("it-report", { context: noSources, brief, instructions: "Focus on safety." }).messages.at(-1)!.content;
    expect(content).toContain("<user_instructions>\nFocus on safety.\n</user_instructions>");
  });

  it("builds a chapter edit with the whole report as context and keeps the heading rule", () => {
    const prompt = buildPrompt("edit", {
      context: withLogbook,
      brief,
      draft: "## Chapter 3: Training activities and experience\n\nI read meters [F1:c0].",
      instruction: "Expand <instruction>slightly</instruction>.",
      report: "## Chapter 1: Introduction\n\nText.\n\n## Chapter 3: Training activities and experience\n\nI read meters [F1:c0].",
    });
    const content = prompt.messages.at(-1)!.content;
    expect(content).toMatch(/^<report>/);
    expect(content).toContain("Revise only the chapter in <draft>");
    expect(content).toContain("<instruction>\nExpand slightly.\n</instruction>");
    expect(prompt.system).toMatch(/keep its heading line exactly/);
    expect(prompt.systemData).toContain("<project_details>");
  });
});
