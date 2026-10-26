import { describe, expect, it } from "vitest";
import { numberTables, tableLabels, undefinedTableIds } from "../tables";

const doc = [
  "## Chapter 2: Review",
  "As {{table:types}} shows, there are two types. See also {{table:costs}}.",
  "{{table:types}} Types of intervention",
  "| a | b |",
  "|---|---|",
  "## Chapter 3: Method",
  "{{table:costs}}: Costs per pupil.",
  "| a | b |",
].join("\n");

describe("numberTables", () => {
  it("numbers captions by chapter and rewrites every mention", () => {
    const out = numberTables(doc, { numbering: "chapter-based", separator: ":" });
    expect(out).toContain("Table 2.1: Types of intervention.");
    expect(out).toContain("Table 3.1: Costs per pupil.");
    expect(out).toContain("As Table 2.1 shows");
    expect(out).toContain("See also Table 3.1.");
    expect(out).not.toContain("{{table");
  });

  it("numbers in sequence when the template says so", () => {
    const out = numberTables(doc, { numbering: "sequential", separator: "." });
    expect(out).toContain("Table 1. Types of intervention.");
    expect(out).toContain("Table 2. Costs per pupil.");
  });

  it("uses the whole document's labels for one part of it", () => {
    const labels = tableLabels(doc, "chapter-based");
    const part = numberTables("See {{table:costs}} later.", { numbering: "chapter-based", separator: ":" }, labels);
    expect(part).toBe("See Table 3.1 later.");
  });

  it("leaves text without markers alone and names a table that was never captioned", () => {
    const plain = "Table 2.1: Written by hand\n| a |";
    expect(numberTables(plain, { numbering: "sequential", separator: ":" })).toBe(plain);
    expect(numberTables("See {{table:ghost}}.", { numbering: "sequential", separator: ":" })).toBe("See the table.");
    expect(undefinedTableIds("See {{table:ghost}}.")).toEqual(["ghost"]);
  });
});
