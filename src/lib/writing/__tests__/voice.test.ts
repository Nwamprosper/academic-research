import { describe, expect, it } from "vitest";
import { findThirdPerson, normaliseWritingStyle, rewriteVoice } from "../voice";

describe("findThirdPerson", () => {
  it("flags the author written about in the third person", () => {
    const text = "## Chapter 3: Activities\n\nThe student was assigned to the maintenance department. Her supervisor taught her to read circuit diagrams.\n\nI later joined the planning team.";
    expect(findThirdPerson(text)).toEqual(["The student was assigned to the maintenance department.", "Her supervisor taught her to read circuit diagrams."]);
  });

  it("ignores quotations, citations, headings, tables and the reference list", () => {
    const text = [
      "## The student experience",
      'My supervisor said, "He expects the student to arrive early."',
      "Smith (2020) argued that he who plans wins.",
      "| he | his |",
      "I worked with the team.",
      "## References",
      "Adams, J. (2019). The student and his work.",
    ].join("\n\n");
    expect(findThirdPerson(text)).toEqual([]);
  });
});

describe("rewriteVoice", () => {
  it("rewrites only the flagged sentences, once", async () => {
    const text = "I joined the team. The student repaired a generator.\n\nThe work was shared.";
    const requests: string[] = [];
    const out = await rewriteVoice(text, "first", async (request) => {
      requests.push(request);
      return "I repaired a generator.";
    });
    expect(out).toBe("I joined the team. I repaired a generator.\n\nThe work was shared.");
    expect(requests).toHaveLength(1);
  });

  it("makes no call when nothing is flagged, and keeps the text if the answer does not match", async () => {
    const never = async () => {
      throw new Error("should not be called");
    };
    expect(await rewriteVoice("I did the work.", "first", never)).toBe("I did the work.");
    expect(await rewriteVoice("She did the work.", "impersonal", async () => "a\n---\nb")).toBe("She did the work.");
  });

  it("defaults the style to first person", () => {
    expect(normaliseWritingStyle("")).toBe("first");
    expect(normaliseWritingStyle("impersonal")).toBe("impersonal");
  });
});
