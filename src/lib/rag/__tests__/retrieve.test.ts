import { describe, expect, it, vi } from "vitest";
import { buildRetrievalQuery, retrieveChunks, type VectorSearchFn } from "../retrieve";
import { chunk } from "./fixtures";

describe("buildRetrievalQuery", () => {
  it("combines question, topic and task intent", () => {
    expect(buildRetrievalQuery("qa", "phonics", "Does it help?")).toBe("Does it help? — phonics");
    expect(buildRetrievalQuery("lit-review", "phonics")).toMatch(/^phonics — findings, themes/);
  });
});

describe("retrieveChunks", () => {
  const embedQuery = vi.fn(async () => [0.1, 0.2]);

  it("caps chunks per paper, keeps the best, and filters unknown papers", async () => {
    const hits = [
      ...Array.from({ length: 10 }, (_, i) => chunk({ paperId: "a", index: i, score: 0.9 - i * 0.01 })),
      chunk({ paperId: "b", index: 0, score: 0.5 }),
      chunk({ paperId: "evil", index: 0, score: 0.99 }),
    ];
    const search: VectorSearchFn = vi.fn(async () => hits);
    const out = await retrieveChunks({ query: "q", paperIds: ["a", "b"], search, embedQuery, perPaperCap: 3, topK: 10 });
    expect(out.chunks.filter((c) => c.paperId === "a")).toHaveLength(3);
    expect(out.chunks.some((c) => c.paperId === "evil")).toBe(false);
    expect(out.chunks.find((c) => c.paperId === "a")?.index).toBe(0);
    expect(out.lowRelevance).toBe(false);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it("runs a targeted search for papers that got no hits and reports papers without text", async () => {
    const search: VectorSearchFn = vi.fn(async ({ paperIds }) => {
      if (paperIds.length === 1 && paperIds[0] === "b") return [chunk({ paperId: "b", index: 2, score: 0.05 })];
      if (paperIds.length === 1) return [];
      return [chunk({ paperId: "a", index: 0, score: 0.8 })];
    });
    const out = await retrieveChunks({ query: "q", paperIds: ["a", "b", "c"], search, embedQuery });
    expect(out.chunks.map((c) => `${c.paperId}:${c.index}`).sort()).toEqual(["a:0", "b:2"]);
    expect(out.papersWithoutChunks).toEqual(["c"]);
    expect(search).toHaveBeenCalledTimes(3);
  });

  it("flags low relevance when nothing clears the threshold", async () => {
    const search: VectorSearchFn = async () => [chunk({ paperId: "a", index: 0, score: 0.1 })];
    const out = await retrieveChunks({ query: "q", paperIds: ["a"], search, embedQuery });
    expect(out.chunks).toHaveLength(1);
    expect(out.lowRelevance).toBe(true);
  });

  it("returns early with no papers", async () => {
    const search = vi.fn();
    const out = await retrieveChunks({ query: "q", paperIds: [], search, embedQuery });
    expect(out).toEqual({ chunks: [], papersWithoutChunks: [], lowRelevance: true });
    expect(search).not.toHaveBeenCalled();
  });
});
