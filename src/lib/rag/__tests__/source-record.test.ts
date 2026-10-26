import { describe, expect, it } from "vitest";
import {
  buildSourceRecord,
  compareRecords,
  contentFingerprint,
  dedupeChunks,
  extractDoi,
  mergeRecords,
  missingFields,
  normalizeDoi,
  normalizeTitle,
  parseAuthorName,
} from "../source-record";

const published = buildSourceRecord({
  doi: "10.1016/j.jcs.2023.01.001",
  title: "Phonics instruction and early reading in Lagos primary schools",
  authors: [{ name: "Chidi Odibo" }, { name: "Ada Eze" }],
  year: 2023,
  venue: "Journal of Early Literacy",
  fullText: true,
});
const preprint = buildSourceRecord({
  doi: "10.31219/osf.io/abcde",
  title: "Phonics Instruction and Early Reading in Lagos Primary Schools.",
  authors: [{ name: "Odibo, Chidi" }],
  year: 2022,
  venue: "OSF Preprints",
});

describe("normalisation", () => {
  it("normalises titles and DOIs", () => {
    expect(normalizeTitle("The Effects of: Phonics, in Schools!")).toBe("effects phonics schools");
    expect(normalizeDoi("https://doi.org/10.1000/ABC.1")).toBe("10.1000/abc.1");
    expect(normalizeDoi("not a doi")).toBeNull();
    expect(extractDoi("Published online. doi:10.1016/j.x.2020.1234.")).toBe("10.1016/j.x.2020.1234");
  });

  it("reads author names without guessing corporates as people", () => {
    expect(parseAuthorName("Chidi Okeke")).toEqual({ author: { surname: "Okeke", initials: "C" }, corporate: false });
    expect(parseAuthorName("Okeke, Chidi Emeka")).toEqual({ author: { surname: "Okeke", initials: "CE" }, corporate: false });
    expect(parseAuthorName("World Health Organization").corporate).toBe(true);
  });
});

describe("completeness", () => {
  it("lists missing fields and never invents them", () => {
    const r = buildSourceRecord({ title: "Untitled notes", authors: [] });
    expect(missingFields(r)).toEqual(["authors", "year", "journal or publisher"]);
    expect(missingFields(published)).toEqual([]);
  });
});

describe("duplicates", () => {
  it("treats the same DOI as the same work", () => {
    expect(compareRecords(published, { ...published, title: "Different wording entirely" })).toBe("same");
  });

  it("treats a preprint and its published copy as one (close title, same first author)", () => {
    expect(compareRecords(published, preprint)).toBe("same");
  });

  it("merges to the published version and fills gaps", () => {
    const merged = mergeRecords(preprint, published);
    expect(merged.doi).toBe("10.1016/j.jcs.2023.01.001");
    expect(merged.venue).toBe("Journal of Early Literacy");
    expect(merged.textDepth).toBe("full-text");
  });

  it("does not merge close titles by different authors", () => {
    const other = { ...preprint, authors: [{ surname: "Bello", initials: "T" }], doi: null };
    expect(compareRecords(published, other)).toBe("possible");
    expect(compareRecords(published, { ...other, title: "Soil erosion in the Niger Delta" })).toBe("different");
  });
});

describe("chunks", () => {
  const a = "Phonics instruction improved decoding among pupils in all twelve schools that took part in the trial.";
  it("drops identical chunks regardless of case and punctuation", () => {
    const out = dedupeChunks([{ text: a }, { text: a.toUpperCase() + "!!" }, { text: "A different passage about spelling." }]);
    expect(out).toHaveLength(2);
  });

  it("drops near-identical chunks", () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    expect(dedupeChunks([{ text: long }, { text: `${long} extra` }])).toHaveLength(1);
  });

  it("gives one fingerprint to the same text under any file name", () => {
    expect(contentFingerprint("Same   paper TEXT.")).toBe(contentFingerprint("same paper text"));
  });
});

describe("collapsing paper rows", () => {
  const row = (id: string, over: Record<string, unknown>) => ({
    id,
    title: "Phonics instruction and early reading in Lagos primary schools",
    authors: [{ name: "Chidi Odibo" }],
    year: 2023,
    venue: "Journal of Early Literacy",
    doi: null,
    landingUrl: null,
    ...over,
  });

  it("keeps the published version of a preprint pair and fills its gaps", async () => {
    const { collapseDuplicatePapers } = await import("../source-record");
    const pre = row("pre", { venue: "OSF Preprints", doi: "10.31219/osf.io/abcde", landingUrl: "https://osf.io/abcde" });
    const pub = row("pub", { doi: "10.1016/j.jel.2023.1" });
    const out = collapseDuplicatePapers([pre, pub, row("other", { title: "Soil erosion in the Niger Delta", authors: [{ name: "Ada Eze" }] })]);
    expect(out.papers.map((p) => p.id)).toEqual(["pub", "other"]);
    expect(out.papers[0].landingUrl).toBe("https://osf.io/abcde");
    expect(out.merged.get("pre")).toBe("pub");
  });

  it("leaves unrelated and unsure pairs alone", async () => {
    const { collapseDuplicatePapers } = await import("../source-record");
    const a = row("a", {});
    const b = row("b", { authors: [{ name: "Tunde Bello" }], year: 2020 });
    const out = collapseDuplicatePapers([a, b]);
    expect(out.papers).toHaveLength(2);
    expect(out.possible).toEqual([["a", "b"]]);
  });
});
