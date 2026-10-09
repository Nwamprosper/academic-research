import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { joinReferenceParts, type ReferencePaper } from "@/lib/ai/citations";
import { BRIEF_DEFAULTS, normaliseBrief } from "@/lib/brief/schema";
import { toPlainText } from "@/lib/generation/plain";
import type { StoredReference } from "@/lib/generation/types";
import { buildPrintReferences, citationStyleOf, styleReferences, type PrintReference } from "../references";

const joinPrinted = (refs: PrintReference[]) => refs.map((r) => joinReferenceParts(r.parts));

const stored: StoredReference[] = [
  { paperId: "p1", inText: "Okafor and Bello, 2021", text: "", title: "", doi: "10.1000/jae.2021.7", url: null, basis: "pdf", cited: true },
  { paperId: "p2", inText: "Adeyemi et al., 2019", text: "", title: "", doi: null, url: null, basis: "abstract", cited: true },
  { paperId: "p3", inText: "Eze, 2020", text: "", title: "", doi: null, url: null, basis: "abstract", cited: true },
  { paperId: "file:f1", inText: "Field survey.xlsx", text: "", title: "Field survey.xlsx", doi: null, url: null, basis: "upload", cited: true },
];

const papers = new Map<string, ReferencePaper>([
  ["p1", { authors: [{ name: "Chinedu Okafor" }, { name: "Musa Bello" }], year: 2021, title: "Microfinance in Lagos", venue: "Journal of African Economies", doi: "10.1000/jae.2021.7", landingUrl: null }],
  ["p2", { authors: [{ name: "Funmilayo Adeyemi" }, { name: "Ngozi Eze" }, { name: "Tunde Bako" }], year: 2019, title: "Loan repayment", venue: "African Development Review", doi: null, landingUrl: null }],
  ["p3", { authors: [{ name: "Ngozi Eze" }], year: 2020, title: "Savings groups", venue: null, doi: null, landingUrl: null }],
]);

const TEXT = "Group lending helps [[cite:p1@4|p1@9]]. Collateral matters [[cite:p2@12]]. Savings too [[cite:p3@-|file:f1@2]].";

describe("APA 7 as the default reference style", () => {
  it("defaults to APA for new projects, briefs and unknown values", () => {
    expect(BRIEF_DEFAULTS.citation_style).toBe("apa");
    expect(normaliseBrief({}).citation_style).toBe("apa");
    expect(normaliseBrief({ citation_style: "Harvard" }).citation_style).toBe("harvard");
    expect(citationStyleOf(undefined)).toBe("apa");
    expect(citationStyleOf("mla")).toBe("mla");
    expect(citationStyleOf("turabian")).toBe("apa");
    expect(citationStyleOf("harvard")).toBe("harvard");
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    expect(schema).toMatch(/citationStyle\s+String\s+@default\("apa"\)/);
  });

  it("writes APA in-text citations as (Author, Year), (A & B, Year) and (A et al., Year), without pages", () => {
    const plain = toPlainText(TEXT, styleReferences(stored, papers, "apa"), "References");
    expect(plain).toContain("Group lending helps (Okafor & Bello, 2021).");
    expect(plain).toContain("Collateral matters (Adeyemi et al., 2019).");
    expect(plain).toContain("Savings too (Eze, 2020; Field survey.xlsx).");
    expect(plain).not.toMatch(/\bpp?\.\s*\d/);
  });

  it("keeps Harvard labels when the project is set to Harvard", () => {
    const plain = toPlainText(TEXT, styleReferences(stored, papers, "harvard"), "References");
    expect(plain).toContain("(Okafor and Bello, 2021)");
    expect(plain).not.toMatch(/\bpp?\.\s*\d/);
  });

  it("builds reference entries without page numbers in both styles", () => {
    const apa = styleReferences(stored, papers, "apa").map((r) => r.text);
    expect(apa[0]).toBe("Okafor, C., & Bello, M. (2021). Microfinance in Lagos. Journal of African Economies. https://doi.org/10.1000/jae.2021.7");
    for (const style of ["apa", "harvard"] as const) {
      for (const entry of joinPrinted(buildPrintReferences(stored, papers, style))) expect(entry).not.toMatch(/\bpp?\.\s*\d/);
    }
  });

  it("leaves uploaded files unchanged", () => {
    const file = styleReferences(stored, papers, "apa").find((r) => r.paperId === "file:f1");
    expect(file).toEqual(stored[3]);
  });
});
