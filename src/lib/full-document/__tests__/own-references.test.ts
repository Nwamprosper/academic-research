import { describe, expect, it } from "vitest";
import { mergeReferences } from "../assemble";
import { isOwnRef, ownReferenceEntries, splitOwnReferences } from "../own-references";

const chapter = [
  "CHAPTER THREE",
  "RESEARCH METHODOLOGY",
  "3.1 Research Design",
  "A descriptive survey design was adopted (Okafor, 2019; World Health Organization, 2020).",
  "",
  "REFERENCES",
  "Okafor, C. (2019). Survey methods in Nigerian schools. Lagos: Unity Press.",
  "World Health Organization (2020). Guidelines on physical activity. Geneva: WHO.",
  "https://www.who.int/publications/i/item/9789240015128",
  "Adeyemi, T. and Bello, K. (2021). Teacher workload and outcomes. Journal of Education, 12(3), 45-60. https://doi.org/10.1234/joe.2021.045.",
  "",
  "APPENDIX A",
  "Questionnaire items 1 to 20.",
].join("\n");

describe("splitOwnReferences", () => {
  it("takes the student's reference list out of the chapter and keeps any appendix", () => {
    const { body, entries } = splitOwnReferences(chapter);
    expect(body).toContain("3.1 Research Design");
    expect(body).toContain("APPENDIX A");
    expect(body).not.toMatch(/REFERENCES/);
    expect(body).not.toContain("Unity Press");
    expect(entries).toHaveLength(3);
    expect(entries[1]).toBe("World Health Organization (2020). Guidelines on physical activity. Geneva: WHO. https://www.who.int/publications/i/item/9789240015128");
  });

  it("splits blank-line separated entries, including wrapped lines", () => {
    const text = "Body text.\n\n## Bibliography\n\nBello, K. (2018). A long title that\nwraps onto a second line. Ibadan: Heinemann.\n\nEze, N. (2022). Another work. Enugu: Snaap.";
    const { body, entries } = splitOwnReferences(text);
    expect(body).toBe("Body text.");
    expect(entries).toEqual(["Bello, K. (2018). A long title that wraps onto a second line. Ibadan: Heinemann.", "Eze, N. (2022). Another work. Enugu: Snaap."]);
  });

  it("leaves a chapter without a reference list unchanged", () => {
    const text = "3.1 Design\nThe references section of the questionnaire was removed.";
    expect(splitOwnReferences(text)).toEqual({ body: text, entries: [] });
  });

  it("ignores a References heading with no dated entries after it", () => {
    const text = "3.1 Design\nReferences\nSee the appendix for details of the scale.";
    expect(splitOwnReferences(text).entries).toEqual([]);
  });
});

describe("ownReferenceEntries", () => {
  it("builds cited entries in the student's wording with author-year labels, DOI and URL", () => {
    const [okafor, who, adeyemi] = ownReferenceEntries(splitOwnReferences(chapter).entries);
    expect(okafor).toMatchObject({ inText: "Okafor, 2019", basis: "own", cited: true, doi: null, url: null });
    expect(isOwnRef(okafor.paperId)).toBe(true);
    expect(who.inText).toBe("World Health Organization, 2020");
    expect(who.url).toBe("https://www.who.int/publications/i/item/9789240015128");
    expect(adeyemi.doi).toBe("10.1234/joe.2021.045");
  });

  it("lists a work cited in two chapters once", () => {
    const a = ownReferenceEntries(["Okafor, C. (2019). Survey methods in Nigerian schools. Lagos: Unity Press."]);
    const b = ownReferenceEntries(["Okafor, C. (2019).  Survey methods in Nigerian schools. Lagos: Unity Press"]);
    expect(mergeReferences([a, b])).toHaveLength(1);
  });
});
