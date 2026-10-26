import { describe, expect, it } from "vitest";
import { buildInTextLabels } from "@/lib/ai/citations";
import type { ContextPaper } from "@/lib/rag/context";
import { abbreviationOf, DEFAULT_SPEC, labelSegments, labelSources, narrativeLabel, plainLabel, UNIZIK_SPEC, type LabelSource } from "../render";
import { toTitleCase, unizikReference } from "../reference";

const src = (key: string, names: string[], year: number | null, extra: Partial<LabelSource> = {}): LabelSource => ({
  key,
  title: `Title of ${key}`,
  authors: names.map((name) => ({ name })),
  year,
  ...extra,
});
const label = (sources: LabelSource[], key: string, spec = UNIZIK_SPEC) => labelSources(sources, spec).get(key)!;

describe("labelSources: authors", () => {
  it("renders one, two and three-or-more authors", () => {
    const s = [src("a", ["Chidi Odibo"], 2023), src("b", ["Chidi Odibo", "Ada Eze"], 2023), src("c", ["Chidi Odibo", "Ada Eze", "Tunde Bello"], 2022)];
    expect(label(s, "a").inText).toBe("Odibo, 2023");
    expect(label(s, "b").inText).toBe("Odibo and Eze, 2023");
    expect(label(s, "c").inText).toBe("Odibo *et al.*, 2022");
    expect(plainLabel(label(s, "c").inText)).toBe("Odibo et al., 2022");
    expect(labelSegments(label(s, "c").inText)).toEqual([
      { text: "Odibo ", italic: false },
      { text: "et al.", italic: true },
      { text: ", 2022", italic: false },
    ]);
  });

  it("handles anonymous, law and corporate sources", () => {
    const s = [
      src("anon", [], 2019),
      src("law", [], 1999, { sourceType: "law", title: "Constitution of the Federal Republic of Nigeria." }),
      src("who", ["World Health Organization"], 2004, { corporateAuthor: true }),
    ];
    expect(label(s, "anon").inText).toBe("Anonymous, 2019");
    expect(label(s, "law").inText).toBe("Constitution of the Federal Republic of Nigeria, 1999");
    expect(label(s, "who")).toEqual({ inText: "World Health Organization (WHO), 2004", inTextLater: "WHO, 2004" });
  });

  it("adds initials only when different first authors share a surname", () => {
    const s = [src("a", ["Chidi Okeke"], 2020), src("b", ["Ngozi Okeke"], 2021), src("c", ["Ada Eze"], 2021)];
    expect(label(s, "a").inText).toBe("Okeke, C., 2020");
    expect(label(s, "b").inText).toBe("Okeke, N., 2021");
    expect(label(s, "c").inText).toBe("Eze, 2021");
  });
});

describe("labelSources: a, b, c across the document", () => {
  it("suffixes same author and year in list order, and only those", () => {
    const s = [src("x", ["Ada Eze"], 2021), src("y", ["Ada Eze"], 2021), src("z", ["Ada Eze"], 2021), src("w", ["Ada Eze"], 2020)];
    expect(["x", "y", "z", "w"].map((k) => label(s, k).inText)).toEqual(["Eze, 2021a", "Eze, 2021b", "Eze, 2021c", "Eze, 2020"]);
  });

  it("uses n.d. with a suffix when a year is missing", () => {
    const s = [src("x", ["Ada Eze"], null), src("y", ["Ada Eze"], null)];
    expect(label(s, "x", DEFAULT_SPEC).inText).toBe("Eze, n.d.a");
  });
});

describe("default spec reproduces today's labels", () => {
  it("matches buildInTextLabels for the same sources", () => {
    const authors = [["Jane Smith"], ["Jane Smith", "Ali Khan"], ["Jane Smith", "Ali Khan", "Li Wei"], []];
    const sources = authors.map((names, i) => src(`p${i}`, names, 2021));
    const papers = sources.map(
      (s, i): ContextPaper => ({ number: i + 1, id: `P${i + 1}`, basis: "pdf", chunkCount: 1, paper: { id: s.key, title: s.title, authors: s.authors, year: s.year, venue: null, doi: null, landingUrl: null, isOpenAccess: false, oaPdfUrl: null, abstract: null } }),
    );
    const old = buildInTextLabels(papers);
    const next = labelSources(sources, DEFAULT_SPEC);
    papers.forEach((p) => expect(next.get(p.paper.id)!.inText).toBe(old.get(p.number)));
  });
});

describe("narrative form and abbreviations", () => {
  it("turns a label into the narrative form", () => {
    expect(narrativeLabel("Odibo and Eze, 2023a")).toBe("Odibo and Eze (2023a)");
    expect(narrativeLabel("Anonymous, n.d.")).toBe("Anonymous (n.d.)");
  });
  it("abbreviates corporate names", () => {
    expect(abbreviationOf("World Health Organization")).toBe("WHO");
    expect(abbreviationOf("Ministry of Education")).toBe("ME");
    expect(abbreviationOf("UNESCO")).toBeNull();
  });
});

describe("unizikReference", () => {
  const journal = {
    title: "phonics instruction and the reading of pupils in lagos",
    authors: [{ name: "Chidi E. Odibo" }, { name: "Ada Eze" }, { name: "Tunde Bello" }],
    year: 2023,
    venue: "journal of early literacy",
    volume: "12",
    issue: "3",
    pages: "45-60",
    doi: "10.1000/jel.2023.3",
    landingUrl: null,
  };
  const text = (p: { lead: string; tail: string }) => `${p.lead}${p.tail}`;

  it("renders a journal article", () => {
    expect(text(unizikReference(journal, "2023"))).toBe(
      "Odibo, C.E., Eze, A. and Bello, T. (2023). Phonics Instruction and the Reading of Pupils in Lagos. Journal of Early Literacy, 12(3): 45–60. https://doi.org/10.1000/jel.2023.3",
    );
  });

  it("renders a book, a chapter and an anonymous web page from what the record holds", () => {
    expect(text(unizikReference({ ...journal, authors: [{ name: "Ada Eze" }], sourceType: "book", venue: null, publisher: "Pearl Press", doi: null }, "2023a"))).toBe(
      "Eze, A. (2023a). Phonics Instruction and the Reading of Pupils in Lagos. Pearl Press.",
    );
    expect(text(unizikReference({ ...journal, sourceType: "chapter", authors: [{ name: "Ada Eze" }], venue: "Reading in West Africa", publisher: "Pearl Press", doi: null }, "2023"))).toBe(
      "Eze, A. (2023). Phonics Instruction and the Reading of Pupils in Lagos. In: Reading in West Africa. Pearl Press. pp. 45–60.",
    );
    expect(text(unizikReference({ ...journal, sourceType: "web-page", authors: [], doi: null, volume: null, issue: null, pages: null, landingUrl: "https://example.org/a" }, "2023", "4 March 2026"))).toBe(
      "Anonymous (2023). Phonics Instruction and the Reading of Pupils in Lagos. Journal of Early Literacy. https://example.org/a Accessed 4 March 2026.",
    );
  });

  it("title-cases without breaking acronyms or small words", () => {
    expect(toTitleCase("the role of ICT in teaching: a case of self-esteem")).toBe("The Role of ICT in Teaching: A Case of Self-Esteem");
  });
});
