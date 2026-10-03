import { describe, expect, it } from "vitest";
import { toRecentPaper, trimTitle } from "../recent-research";

const work = {
  id: "https://openalex.org/W1",
  doi: "https://doi.org/10.1038/example",
  title: "Loss-of-function mutation in <i>Omicron</i> variants reduces spike protein expression",
  publication_date: "2026-08-12",
  authorships: [
    { author: { display_name: "Michelle N. Vu" }, countries: [] },
    { author: { display_name: "Second Author" }, countries: ["US"] },
  ],
  primary_topic: { field: { display_name: "Medicine" } },
  primary_location: { landing_page_url: "https://example.org", source: { display_name: "Nature Communications" } },
};

describe("toRecentPaper", () => {
  it("maps real metadata only, with the first author and the first listed country", () => {
    expect(toRecentPaper(work)).toEqual({
      id: "https://openalex.org/W1",
      title: "Loss-of-function mutation in Omicron variants reduces spike protein expression",
      authors: "Michelle N. Vu et al.",
      country: "United States",
      date: "2026-08-12",
      field: "Medicine",
      venue: "Nature Communications",
      url: "https://doi.org/10.1038/example",
    });
  });

  it("drops works without a title, link, author country or date", () => {
    expect(toRecentPaper({ ...work, title: null })).toBeNull();
    expect(toRecentPaper({ ...work, doi: null, primary_location: null })).toBeNull();
    expect(toRecentPaper({ ...work, authorships: [{ author: { display_name: "A" }, countries: [] }] })).toBeNull();
    expect(toRecentPaper({ ...work, publication_date: null })).toBeNull();
  });

  it("falls back to the landing page when there is no DOI", () => {
    expect(toRecentPaper({ ...work, doi: null })?.url).toBe("https://example.org");
  });
});

describe("trimTitle", () => {
  it("trims long titles at a word boundary", () => {
    const long = "word ".repeat(40).trim();
    const out = trimTitle(long, 30);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(31);
  });
});
