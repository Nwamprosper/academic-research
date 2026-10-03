import { describe, expect, it } from "vitest";
import {
  apaInTextLabel,
  apaReferenceParts,
  formatApaReference,
  formatReference,
  harvardReferenceParts,
  joinReferenceParts,
  type ReferencePaper,
} from "../citations";
import type { ContextPaper } from "@/lib/rag/context";

const paper = (over: Partial<ReferencePaper> = {}): ReferencePaper => ({
  authors: [{ name: "John Kelechi Smith" }, { name: "Ada Okafor" }],
  year: 2021,
  title: "Microfinance and women's enterprise in Lagos.",
  venue: "Journal of African Economies",
  doi: "10.1000/jae.2021.7",
  landingUrl: null,
  ...over,
});

describe("APA 7 reference formatter", () => {
  it("formats two authors with a comma and ampersand, spaced initials, year and DOI", () => {
    expect(formatApaReference(paper(), "Smith and Okafor, 2021")).toBe(
      "Smith, J. K., & Okafor, A. (2021). Microfinance and women's enterprise in Lagos. Journal of African Economies. https://doi.org/10.1000/jae.2021.7",
    );
  });

  it("formats one author, n.d., a year suffix and a landing URL without 'Available at'", () => {
    const text = formatApaReference(paper({ authors: [{ name: "Bello, Musa" }], year: null, doi: null, landingUrl: "https://example.org/w1" }), "Bello, n.d.b");
    expect(text).toBe("Bello, M. (n.d.b). Microfinance and women's enterprise in Lagos. Journal of African Economies. https://example.org/w1");
  });

  it("lists up to 20 authors, then the first 19, an ellipsis and the last", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Grace Surname${i + 1}` }));
    const twenty = formatApaReference(paper({ authors: many(20) }), "Surname1 et al., 2021");
    expect(twenty).toContain("Surname19, G., & Surname20, G. (2021).");
    const lead = apaReferenceParts(paper({ authors: many(21) }), "Surname1 et al., 2021").lead;
    expect(lead).toContain("Surname19, G., . . . Surname21, G. (2021).");
    expect(lead).not.toContain("Surname20");
  });

  it("moves the title to the author position when there are no authors and keeps a question mark", () => {
    expect(formatApaReference(paper({ authors: [], title: "Does credit help?", venue: null, doi: null }), "Anon., 2021")).toBe(
      "Does credit help? (2021).",
    );
  });

  it("splits the venue out so it can be set in italics", () => {
    const parts = apaReferenceParts(paper(), "Smith and Okafor, 2021");
    expect(parts.venue).toBe("Journal of African Economies");
    expect(joinReferenceParts(parts)).toBe(formatApaReference(paper(), "Smith and Okafor, 2021"));
  });

  it("joins two-author in-text labels with an ampersand", () => {
    expect(apaInTextLabel("Smith and Okafor, 2021")).toBe("Smith & Okafor, 2021");
    expect(apaInTextLabel("Smith and Okafor, 2021a")).toBe("Smith & Okafor, 2021a");
    expect(apaInTextLabel("Smith et al., n.d.")).toBe("Smith et al., n.d.");
    expect(apaInTextLabel("Bello, 2020")).toBe("Bello, 2020");
  });
});

describe("Harvard reference parts", () => {
  it("joins to exactly the stored Harvard text", () => {
    const p = paper();
    const ctx = { number: 1, paper: { id: "p1", ...p }, basis: "abstract" } as unknown as ContextPaper;
    expect(joinReferenceParts(harvardReferenceParts(p, "Smith and Okafor, 2021"))).toBe(formatReference(ctx, "Smith and Okafor, 2021"));
    expect(formatReference(ctx, "Smith and Okafor, 2021")).toBe(
      "Smith, J.K. and Okafor, A. (2021) Microfinance and women's enterprise in Lagos. Journal of African Economies. https://doi.org/10.1000/jae.2021.7",
    );
  });
});
