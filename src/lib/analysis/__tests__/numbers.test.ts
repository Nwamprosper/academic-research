import { describe, expect, it } from "vitest";
import { uncitedText, unmatchedNumbers } from "../numbers";

describe("uncitedText", () => {
  const text = [
    "### Income and savings",
    "Savings rose by 23.4% among users. This agrees with a rise of 41% in Kenya [P1:c2]. Mean age was 31.7 years.",
    "Earlier work found 18 of 40 groups saved more [P2:c1; P3:c4]. (Further detail follows.)",
  ].join("\n");

  it("keeps only the sentences without a citation", () => {
    const uncited = uncitedText(text);
    expect(uncited).toContain("Savings rose by 23.4% among users.");
    expect(uncited).toContain("Mean age was 31.7 years.");
    expect(uncited).toContain("(Further detail follows.)");
    expect(uncited).not.toContain("41%");
    expect(uncited).not.toContain("18 of 40");
  });

  it("lets a discussion quote a study's figures only in a cited sentence", () => {
    expect(unmatchedNumbers(uncitedText(text), [23.4, 31.7])).toEqual([]);
    expect(unmatchedNumbers(uncitedText("Savings rose by 41% among users."), [23.4])).toEqual(["41"]);
  });
});
