import { describe, expect, it } from "vitest";
import { joinReferenceParts, type ReferencePaper } from "../citations";
import { inTextLabelFor, joinCitationLabels, referencePartsFor } from "../citation-styles";

const paper: ReferencePaper = {
  authors: [{ name: "Jane K. Smith" }, { name: "Ali Khan" }, { name: "Li Wei" }],
  year: 2021,
  title: "Phonics and reading outcomes.",
  venue: "Journal of Reading",
  doi: "10.1000/abc",
  landingUrl: null,
};
const two: ReferencePaper = { ...paper, authors: [{ name: "Jane K. Smith" }, { name: "Ali Khan" }] };
const text = (style: "mla" | "chicago" | "vancouver" | "ieee", p = paper, n = 1) => joinReferenceParts(referencePartsFor(style, p, n));

describe("MLA 9", () => {
  it("lists one author first-name style and abbreviates three or more with et al", () => {
    expect(text("mla")).toBe("Smith, Jane K., et al. “Phonics and reading outcomes.” Journal of Reading, 2021, https://doi.org/10.1000/abc.");
    expect(text("mla", two)).toContain("Smith, Jane K., and Ali Khan.");
  });
  it("uses the author only in text", () => {
    expect(inTextLabelFor("mla", "Smith and Khan, 2021", 1)).toBe("Smith and Khan");
  });
});

describe("Chicago author-date", () => {
  it("puts the year after the authors", () => {
    expect(text("chicago")).toBe("Smith, Jane K., Ali Khan, and Li Wei. 2021. “Phonics and reading outcomes.” Journal of Reading. https://doi.org/10.1000/abc.");
    expect(inTextLabelFor("chicago", "Smith et al., 2021", 1)).toBe("Smith et al. 2021");
  });
});

describe("Vancouver", () => {
  it("numbers the entry and uses surname with unpunctuated initials", () => {
    expect(text("vancouver", paper, 3)).toBe("3. Smith JK, Khan A, Wei L. Phonics and reading outcomes. Journal of Reading. 2021. https://doi.org/10.1000/abc");
    expect(inTextLabelFor("vancouver", "Smith, 2021", 3)).toBe("[3]");
  });
});

describe("IEEE", () => {
  it("numbers the entry and puts initials first", () => {
    expect(text("ieee", paper, 2)).toBe("[2] J. K. Smith, A. Khan, and L. Wei, “Phonics and reading outcomes,” Journal of Reading, 2021, doi: 10.1000/abc.");
  });
  it("joins numeric labels without parentheses and author labels with semicolons", () => {
    expect(joinCitationLabels(["[1]", "[2]"])).toBe("[1], [2]");
    expect(joinCitationLabels(["Smith 2021", "Khan 2020"])).toBe("(Smith 2021; Khan 2020)");
  });
});

describe("metadata is never invented", () => {
  it("shows n.d. and omits missing links instead of guessing", () => {
    const bare: ReferencePaper = { authors: [], year: null, title: "An untitled working paper", venue: null, doi: null, landingUrl: null };
    for (const style of ["mla", "chicago", "vancouver", "ieee"] as const) {
      const out = text(style, bare);
      expect(out).toContain("n.d.");
      expect(out).not.toContain("http");
    }
  });
});
