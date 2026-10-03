import { describe, expect, it, vi } from "vitest";
import {
  buildLexicalQuery,
  buildRetrievalQuery,
  fuseRankings,
  queryText,
  retrieveChunks,
  searchTerms,
  type LeadChunksFn,
  type LexicalSearchFn,
  type RetrievalBackend,
  type VectorSearchFn,
} from "../retrieve";
import { chunk } from "./fixtures";

function backend(overrides: Partial<RetrievalBackend> = {}): RetrievalBackend {
  return {
    lexicalSearch: vi.fn<LexicalSearchFn>(async () => []),
    leadChunks: vi.fn<LeadChunksFn>(async () => []),
    ...overrides,
  };
}

describe("buildRetrievalQuery", () => {
  it("combines question, title and topic as the focus, and the task intent", () => {
    expect(buildRetrievalQuery("qa", "phonics", "Does it help?")).toEqual({ focus: "Does it help? — phonics" });
    const review = buildRetrievalQuery("lit-review", "phonics", undefined, "Phonics in Lagos primary schools");
    expect(review.focus).toBe("Phonics in Lagos primary schools — phonics");
    expect(review.intent).toMatch(/^findings, themes/);
    expect(queryText(review)).toMatch(/^Phonics in Lagos primary schools — phonics — findings, themes/);
  });

  it("drops a title that repeats the topic", () => {
    expect(buildRetrievalQuery("qa", "Phonics", undefined, " phonics ").focus).toBe("phonics");
  });
});

describe("buildLexicalQuery", () => {
  it("ORs safe, de-duplicated terms and keeps focus terms out of the intent list", () => {
    const query = buildLexicalQuery({ focus: "Effect of phonics on reading in 2020 (Lagos)!", intent: "findings, reading and methods" });
    expect(query.primary).toBe("effect | phonics | reading | 2020 | lagos");
    expect(query.secondary).toBe("findings | methods");
  });

  it("strips tsquery operators and other punctuation", () => {
    const query = buildLexicalQuery({ focus: "a & b | c:* !(x) 'drop' <-> table; --" });
    expect(query.primary).toBe("drop | table");
    expect(query.primary).toMatch(/^[\p{L}\p{M}\p{N} |]*$/u);
  });

  it("returns empty lists when nothing is searchable", () => {
    expect(buildLexicalQuery({ focus: "of the and", intent: "" })).toEqual({ primary: "", secondary: "" });
    expect(searchTerms("Ẹ̀kọ́ èdè Yorùbá", 5)).toEqual(["ẹ̀kọ́", "èdè", "yorùbá"]);
  });
});

describe("fuseRankings", () => {
  it("ranks chunks found by both searches first", () => {
    const fused = fuseRankings([
      [chunk({ paperId: "a", index: 0 }), chunk({ paperId: "a", index: 1 })],
      [chunk({ paperId: "a", index: 1 }), chunk({ paperId: "b", index: 0 })],
    ]);
    expect(fused.map((c) => `${c.paperId}:${c.index}`)).toEqual(["a:1", "a:0", "b:0"]);
  });
});

describe("retrieveChunks (full-text)", () => {
  it("caps chunks per paper, keeps the best, and filters unknown papers", async () => {
    const hits = [
      ...Array.from({ length: 10 }, (_, i) => chunk({ paperId: "a", index: i, score: 0.9 - i * 0.01 })),
      chunk({ paperId: "b", index: 0, score: 0.5 }),
      chunk({ paperId: "evil", index: 0, score: 0.99 }),
    ];
    const b = backend({ lexicalSearch: vi.fn<LexicalSearchFn>(async () => hits) });
    const out = await retrieveChunks({ query: { focus: "phonics" }, paperIds: ["a", "b"], backend: b, perPaperCap: 3, topK: 10 });
    expect(out.chunks.filter((c) => c.paperId === "a")).toHaveLength(3);
    expect(out.chunks.some((c) => c.paperId === "evil")).toBe(false);
    expect(out.chunks.find((c) => c.paperId === "a")?.index).toBe(0);
    expect(out.lowRelevance).toBe(false);
    expect(b.lexicalSearch).toHaveBeenCalledWith({ query: { primary: "phonics", secondary: "" }, paperIds: ["a", "b"], limit: 30 });
    expect(b.leadChunks).not.toHaveBeenCalled();
  });

  it("represents every picked paper with its lead chunks when the query matches little", async () => {
    const b = backend({
      lexicalSearch: vi.fn<LexicalSearchFn>(async () => [chunk({ paperId: "a", index: 4, score: 0.3 })]),
      leadChunks: vi.fn<LeadChunksFn>(async () => [chunk({ paperId: "b", index: 0, section: "Abstract" })]),
    });
    const out = await retrieveChunks({ query: { focus: "phonics" }, paperIds: ["a", "b", "c"], backend: b });
    expect(b.leadChunks).toHaveBeenCalledWith({ paperIds: ["b", "c"], perPaper: 1 });
    expect(out.chunks.map((c) => `${c.paperId}:${c.index}`)).toEqual(["a:4", "b:0"]);
    expect(out.chunks.find((c) => c.paperId === "b")?.score).toBe(0);
    expect(out.papersWithoutChunks).toEqual(["c"]);
    expect(out.lowRelevance).toBe(false);
  });

  it("fills a single paper up to fillPerPaper for summaries and flags low relevance when nothing matched", async () => {
    const lead = Array.from({ length: 8 }, (_, i) => chunk({ paperId: "a", index: i }));
    const b = backend({ leadChunks: vi.fn<LeadChunksFn>(async () => lead) });
    const out = await retrieveChunks({ query: { focus: "zzz" }, paperIds: ["a"], backend: b, topK: 8, perPaperCap: 8, fillPerPaper: 8, minScore: 0 });
    expect(out.chunks).toHaveLength(8);
    expect(out.lowRelevance).toBe(true);
    expect(b.leadChunks).toHaveBeenCalledWith({ paperIds: ["a"], perPaper: 8 });
  });

  it("skips the full-text query when no term is searchable", async () => {
    const b = backend({ leadChunks: vi.fn<LeadChunksFn>(async () => [chunk({ paperId: "a", index: 0 })]) });
    const out = await retrieveChunks({ query: { focus: "of the" }, paperIds: ["a"], backend: b });
    expect(b.lexicalSearch).not.toHaveBeenCalled();
    expect(out.chunks).toHaveLength(1);
  });

  it("returns early with no papers", async () => {
    const b = backend();
    const out = await retrieveChunks({ query: { focus: "q" }, paperIds: [], backend: b });
    expect(out).toEqual({ chunks: [], papersWithoutChunks: [], lowRelevance: true });
    expect(b.lexicalSearch).not.toHaveBeenCalled();
  });
});

describe("retrieveChunks (hybrid)", () => {
  it("merges full-text and vector hits by reciprocal rank fusion", async () => {
    const embedQuery = vi.fn(async () => [0.1, 0.2]);
    const search: VectorSearchFn = vi.fn(async () => [chunk({ paperId: "a", index: 2, score: 0.8 }), chunk({ paperId: "a", index: 1, score: 0.7 })]);
    const b = backend({
      lexicalSearch: vi.fn<LexicalSearchFn>(async () => [chunk({ paperId: "a", index: 1, score: 0.4 }), chunk({ paperId: "a", index: 3, score: 0.3 })]),
      vector: { search, embedQuery },
    });
    const out = await retrieveChunks({ query: { focus: "phonics", intent: "findings" }, paperIds: ["a"], backend: b, topK: 3 });
    expect(embedQuery).toHaveBeenCalledWith("phonics — findings");
    expect(out.chunks[0].index).toBe(1);
    expect(out.chunks.map((c) => c.index).sort()).toEqual([1, 2, 3]);
  });

  it("does not count weak vector hits as relevant", async () => {
    const b = backend({
      vector: { search: vi.fn(async () => [chunk({ paperId: "a", index: 0, score: 0.1 })]), embedQuery: async () => [1] },
    });
    const out = await retrieveChunks({ query: { focus: "zzz" }, paperIds: ["a"], backend: b });
    expect(out.chunks).toHaveLength(1);
    expect(out.lowRelevance).toBe(true);
  });

  it("falls back to full text when the embedding call fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const b = backend({
      lexicalSearch: vi.fn<LexicalSearchFn>(async () => [chunk({ paperId: "a", index: 5, score: 0.2 })]),
      vector: { search: vi.fn(), embedQuery: async () => Promise.reject(new Error("down")) },
    });
    const out = await retrieveChunks({ query: { focus: "phonics" }, paperIds: ["a"], backend: b });
    expect(out.chunks.map((c) => c.index)).toEqual([5]);
    expect(out.lowRelevance).toBe(false);
  });
});
