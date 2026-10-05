import { describe, expect, it } from "vitest";
import { normaliseRewrittenUnit, outlineUnits, replaceUnit, unitLabel } from "../outline";

const DOC = [
  "## Chapter 1: Introduction",
  "",
  "Opening words of the first chapter [P1:c2 p.3].",
  "",
  "### Background",
  "",
  "Background text that sets the scene.",
  "",
  "### Aims",
  "",
  "The aims of the study are listed here.",
  "",
  "## Chapter 2: Literature Review",
  "",
  "Whole chapter with no sections.",
  "",
  "## Chapter 3: Method",
  "",
  "### Design",
  "",
  "Design text.",
  "",
  "## References",
  "",
  "Smith, J. (2020) A study.",
  "",
].join("\n");

describe("outlineUnits", () => {
  it("splits parts into an opening, sections, or the whole part, and leaves out the references", () => {
    const units = outlineUnits(DOC);
    expect(units.map((u) => [u.id, u.kind, u.title])).toEqual([
      ["p1.0", "intro", "Introduction"],
      ["p1.1", "section", "Background"],
      ["p1.2", "section", "Aims"],
      ["p2", "part", "Literature Review"],
      ["p3.1", "section", "Design"],
    ]);
    expect(units[1].chapter).toBe(1);
    expect(units[1].text).toBe("### Background\n\nBackground text that sets the scene.");
    expect(units[0].text).toBe("Opening words of the first chapter [P1:c2 p.3].");
  });

  it("locks the student's own chapters", () => {
    const units = outlineUnits(DOC, { ownChapters: ["chapter-2"] });
    expect(units.find((u) => u.id === "p2")?.locked).toBe(true);
    expect(units.find((u) => u.id === "p1.1")?.locked).toBe(false);
  });

  it("handles unchaptered papers", () => {
    const units = outlineUnits("## Introduction\n\nText.\n\n## Discussion\n\n### Limits\n\nMore.");
    expect(units.map((u) => u.id)).toEqual(["p1", "p2.1"]);
    expect(units[0].chapter).toBeNull();
    expect(unitLabel(units[1])).toBe("Discussion: Limits");
  });

  it("labels units for the screen", () => {
    const units = outlineUnits(DOC);
    expect(unitLabel(units[0])).toBe("Chapter 1: opening");
    expect(unitLabel(units[2])).toBe("Chapter 1, section 1.2: Aims");
    expect(unitLabel(units[3])).toBe("Chapter 2: Literature Review");
  });
});

describe("replaceUnit", () => {
  it("changes only the chosen section and keeps every other byte", () => {
    const next = replaceUnit(DOC, "p1.2", "### Aims\n\nNew aims.")!;
    expect(next).toBe(DOC.replace("The aims of the study are listed here.", "New aims."));
  });

  it("replaces an opening and a whole part", () => {
    expect(replaceUnit(DOC, "p1.0", "Fresh opening.")).toBe(DOC.replace("Opening words of the first chapter [P1:c2 p.3].", "Fresh opening."));
    expect(replaceUnit(DOC, "p2", "## Chapter 2: Literature Review\n\nRewritten.")).toBe(DOC.replace("Whole chapter with no sections.", "Rewritten."));
  });

  it("keeps the gap before the next heading at the end of a part", () => {
    const next = replaceUnit(DOC, "p3.1", "### Design\n\nChanged design.\n\n\n")!;
    expect(next).toContain("Changed design.\n\n## References");
  });

  it("returns null for a missing unit", () => {
    expect(replaceUnit(DOC, "p9.1", "x")).toBeNull();
  });
});

describe("normaliseRewrittenUnit", () => {
  it("keeps the original heading and turns other headings into sub-headings", () => {
    const unit = outlineUnits(DOC)[1];
    expect(normaliseRewrittenUnit(unit, "### Background (revised)\n\nText.\n\n## Extra\n\nMore.")).toBe("### Background\n\nText.\n\n#### Extra\n\nMore.");
  });

  it("gives an opening no heading", () => {
    const unit = outlineUnits(DOC)[0];
    expect(normaliseRewrittenUnit(unit, "## Chapter 1: Introduction\n\nOpening.")).toBe("Opening.");
  });

  it("does not change the outline of the document after a splice", () => {
    const unit = outlineUnits(DOC)[1];
    const next = replaceUnit(DOC, unit.id, normaliseRewrittenUnit(unit, "## Wrong level\n\nBody.\n\n### Sub\n\nMore."))!;
    expect(outlineUnits(next).map((u) => u.id)).toEqual(outlineUnits(DOC).map((u) => u.id));
  });
});
