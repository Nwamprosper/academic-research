import { describe, expect, it } from "vitest";
import type { StoredReference } from "@/lib/generation/types";
import { joinSegments, mergeReferences, numberingOk, outlineOf, placeholdersIn, sortReferences } from "../assemble";

const ref = (paperId: string, text: string, cited: boolean): StoredReference => ({
  paperId,
  inText: text.split(",")[0],
  text,
  title: text,
  doi: null,
  url: null,
  basis: "pdf",
  cited,
});

describe("assembling a full document", () => {
  it("merges references from every segment by source, cited when any segment cited it", () => {
    const merged = mergeReferences([
      [ref("p1", "Zed, A. (2020)", false), ref("p2", "Adams, B. (2019)", true)],
      [ref("p1", "Zed, A. (2020)", true), ref("p3", "Moss, C. (2021)", false)],
      null,
    ]);
    expect(merged.map((r) => [r.paperId, r.cited])).toEqual([
      ["p1", true],
      ["p2", true],
      ["p3", false],
    ]);
  });

  it("sorts cited entries the template's way, uncited ones after", () => {
    const entries = [ref("p1", "Zed, A. (2020)", true), ref("p2", "Adams, B. (2019)", true), ref("p3", "Moss, C. (2021)", false)];
    expect(sortReferences(entries, "alphabetical", "").map((r) => r.paperId)).toEqual(["p2", "p1", "p3"]);
    const content = "First [[cite:p1@-]] then [[cite:p2@-]].";
    expect(sortReferences(entries, "order-of-appearance", content).map((r) => r.paperId)).toEqual(["p1", "p2", "p3"]);
  });

  it("checks chapter numbering and lists the placeholders left", () => {
    const doc = joinSegments(["## Chapter 1: Introduction\n\nIn [Name of institution].", null, "## Chapter 2: Literature Review\n\n[Add: Theoretical Framework] [P1:c2]"]);
    expect(numberingOk(doc, true)).toBe(true);
    expect(numberingOk("## Chapter 1: A\n\n## Chapter 3: B", true)).toBe(false);
    expect(numberingOk("## Introduction", false)).toBe(true);
    expect(placeholdersIn(doc)).toEqual(["[Name of institution]", "[Add: Theoretical Framework]"]);
  });

  it("outlines a chapter from its headings and section openings", () => {
    const outline = outlineOf("## Chapter 1: Intro\n\nLong opening text here [P1:c1].\n\n### Background\n\nMore text.", 10);
    expect(outline).toContain("## Chapter 1: Intro");
    expect(outline).toContain("### Background");
    expect(outline).not.toContain("[P1:c1]");
  });
});
