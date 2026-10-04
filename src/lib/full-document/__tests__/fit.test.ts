import { describe, expect, it } from "vitest";
import { addedNumbers, CHECKS_MARKER, finishFit, headingMatches, missingPlaceholder, structureChecks, tablesCaptioned } from "../fit";
import type { PlannedSection } from "../plan";

const section = (title: string): PlannedSection => ({ id: title.toLowerCase().replace(/\W+/g, "-"), title, requirement: "required", children: [] });
const SECTIONS = [section("Research Design"), section("Population of the Study"), section("Validity and Reliability of the Instrument")];
const HEADING = "## Chapter 3: Research Methodology";
const ORIGINAL = [
  "RESEARCH DESIGN",
  "A survey design was used.",
  "POPULATION",
  "The population was 1,250 traders, from which 300 were sampled.",
].join("\n");

describe("fitting an uploaded chapter", () => {
  it("finds numbers the rewrite added (headings, captions and placeholders are ignored)", () => {
    expect(addedNumbers("1,250 traders and 300 sampled", "1250 traders; 300 sampled")).toEqual([]);
    expect(addedNumbers("300 sampled", "### 3.2 Population\n\nTable 3.1 shows 300 sampled. [Add: 3 things]")).toEqual([]);
    expect(addedNumbers("300 sampled", "320 were sampled")).toEqual(["320"]);
  });

  it("matches headings to template sections and checks order", () => {
    expect(headingMatches("3.2 Population of the Study", "Population of the Study")).toBe(true);
    expect(headingMatches("Population", "Population of the Study")).toBe(true);
    expect(headingMatches("Data Analysis", "Population of the Study")).toBe(false);
    const checks = structureChecks("### Population of the Study\n\nx\n\n### Research Design\n\ny", SECTIONS);
    expect(checks.missing).toEqual(["Validity and Reliability of the Instrument"]);
    expect(checks.ordered).toBe(false);
  });

  it("checks that tables carry a caption", () => {
    expect(tablesCaptioned("Table 4.1: Sex of respondents\n\n| a | b |\n|---|---|\n| 1 | 2 |")).toBe(true);
    expect(tablesCaptioned("Some text\n\n| a | b |\n|---|---|")).toBe(false);
  });

  it("keeps a faithful rewrite and adds placeholders for missing sections", () => {
    const output = [
      HEADING,
      "### Research Design",
      "A survey design was used.",
      "### Population of the Study",
      "The population was 1,250 traders, from which 300 were sampled.",
      CHECKS_MARKER,
      JSON.stringify({ tables_figures_captioned: true, objectives_addressed: true, suggestions: ["Describe the sampling technique."] }),
    ].join("\n\n");
    const fitted = finishFit({ heading: HEADING, original: ORIGINAL, output, sections: SECTIONS, hasObjectives: true });
    expect(fitted.checks.kept_original).toBe(false);
    expect(fitted.markdown).toContain(missingPlaceholder("Validity and Reliability of the Instrument"));
    expect(fitted.checks.required_sections_present).toBe(false);
    expect(fitted.checks.missing_sections).toEqual(["Validity and Reliability of the Instrument"]);
    expect(fitted.checks.objectives_addressed).toBe(true);
    expect(fitted.checks.suggestions).toEqual(["Describe the sampling technique."]);
    expect(fitted.markdown.startsWith(HEADING)).toBe(true);
  });

  it("keeps the student's own text when the rewrite changed a number", () => {
    const output = `${HEADING}\n\n### Research Design\n\nA survey design was used.\n\n### Population of the Study\n\nThe population was 1,500 traders.`;
    const fitted = finishFit({ heading: HEADING, original: ORIGINAL, output, sections: SECTIONS, hasObjectives: false });
    expect(fitted.added).toEqual(["1,500"]);
    expect(fitted.checks.kept_original).toBe(true);
    expect(fitted.markdown).toContain("The population was 1,250 traders, from which 300 were sampled.");
    expect(fitted.checks.objectives_addressed).toBeNull();
  });

  it("keeps the student's own text when there is no answer at all", () => {
    const fitted = finishFit({ heading: HEADING, original: ORIGINAL, output: "", sections: SECTIONS, hasObjectives: false });
    expect(fitted.checks.kept_original).toBe(true);
    expect(fitted.markdown).toContain("A survey design was used.");
  });
});
