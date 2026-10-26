import { describe, expect, it } from "vitest";
import { FULL_DOCUMENT_PROMPTS, fullSystemPrompt } from "@/lib/full-document/prompts";
import { planSegments } from "@/lib/full-document/plan";
import { resolveLayout } from "@/lib/templates/layout";
import { schoolOf } from "@/lib/templates/schools";
import { DEFAULT_PROFILE, docTypeProfile, profileDocType, profileFor } from "../profile";

/**
 * Golden guard for the default school: these snapshots capture today's behaviour. They must not change when a
 * school is added or a Part A feature lands, unless the change to default output is deliberate.
 */
describe("default profile", () => {
  it("is used for null and unknown ids and carries no overrides", () => {
    expect(profileFor(null)).toBe(DEFAULT_PROFILE);
    expect(profileFor("nowhere")).toBe(DEFAULT_PROFILE);
    expect(docTypeProfile("nowhere", "seminar-paper")).toBeUndefined();
    expect(schoolOf("seminar-paper", "nowhere")).toBeNull();
  });

  it("maps work types to profile document types", () => {
    expect(profileDocType("seminar-paper")).toBe("seminar-paper");
    expect(profileDocType("undergraduate-project")).toBe("research-project");
    expect(profileDocType("it-report")).toBe("it-report");
    expect(profileDocType("term-paper")).toBeUndefined();
  });

  it("keeps the default system prompts unchanged", () => {
    for (const task of Object.keys(FULL_DOCUMENT_PROMPTS) as (keyof typeof FULL_DOCUMENT_PROMPTS)[]) {
      expect(fullSystemPrompt(task, null)).toMatchSnapshot(task);
    }
  });

  it("keeps the default layout and plan unchanged", () => {
    for (const workType of ["seminar-paper", "undergraduate-project"] as const) {
      const { template } = resolveLayout({ kind: "full-document", workType });
      expect(template.formatting).toMatchSnapshot(`${workType} formatting`);
      expect(planSegments(template, { workType, studyType: "quantitative" })).toMatchSnapshot(`${workType} plan`);
    }
  });
});
