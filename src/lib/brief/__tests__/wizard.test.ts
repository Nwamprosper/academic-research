import { describe, expect, it } from "vitest";
import { buildBriefSection } from "@/lib/ai/prompts/brief";
import { buildPrompt } from "@/lib/ai/prompts";
import { emptyBrief, EXPERIENCE_FIELDS, normaliseBrief, SEPARATE_FIELDS, WIZARD_FIELDS } from "../schema";

describe("industrial training wizard fields", () => {
  it("keeps the answers through normalisation and leaves unanswered ones empty", () => {
    const brief = normaliseBrief({ company_description: "A cement plant.", exp_tools: "Lathe and welding set", wizard_step: "3" });
    expect(brief.company_description).toBe("A cement plant.");
    expect(brief.exp_tools).toBe("Lathe and welding set");
    expect(brief.exp_skills).toBe("");
    expect(brief.wizard_step).toBe("3");
  });

  it("treats the wizard answers as separate fields that are never read from a description", () => {
    for (const f of [...EXPERIENCE_FIELDS, "company_description", "weekly_log", "wizard_step"] as const) expect(SEPARATE_FIELDS.has(f)).toBe(true);
    expect(WIZARD_FIELDS).not.toContain("project_type");
    expect(WIZARD_FIELDS).not.toContain("citation_style");
  });

  it("writes only the answered questions into the prompt block, and never the step", () => {
    const section = buildBriefSection({ ...emptyBrief(), project_type: "it-report", exp_responsibilities: "Daily inspection of the kiln", wizard_step: "4" });
    expect(section).toContain("exp_responsibilities:");
    expect(section).toContain("Daily inspection of the kiln");
    expect(section).not.toContain("exp_skills");
    expect(section).not.toContain("wizard_step");
  });

  it("builds the report request with nothing to cite and no sources line", () => {
    const content = buildPrompt("it-report", { context: { text: "", papers: [], files: [], sources: [], tokenCount: 0, droppedChunks: 0 }, brief: { ...emptyBrief(), project_type: "it-report" } }).messages.at(-1)!.content;
    expect(content).toContain("Nothing may be cited");
    expect(content).not.toContain("Available sources");
    expect(content).toContain("## Chapter 2: Profile of the Host Organisation");
  });
});
