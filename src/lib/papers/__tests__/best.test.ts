import { describe, expect, it } from "vitest";
import { buildShortlist, reasonFor, shortlistSize, type Candidate } from "../best";

const YEAR = 2026;

function candidate(id: string, over: Partial<Candidate> = {}): Candidate {
  return { id, rank: 1, searches: 1, year: 2024, citedByCount: 10, access: "full-text", nigerian: false, african: false, ...over };
}

describe("shortlistSize", () => {
  it("sizes by writing type and never offers more than 20 Core papers", () => {
    expect(shortlistSize("undergraduate-project")).toEqual({ core: 20, reserve: 10 });
    expect(shortlistSize("seminar-paper")).toEqual({ core: 12, reserve: 5 });
    expect(shortlistSize("it-report")).toEqual({ core: 8, reserve: 4 });
    expect(shortlistSize(null)).toEqual({ core: 15, reserve: 5 });
    expect(shortlistSize("phd-thesis").core).toBeLessThanOrEqual(20);
  });
});

describe("buildShortlist", () => {
  it("splits into Core then Reserve, each ordered by score", () => {
    const pool = Array.from({ length: 10 }, (_, i) => candidate(`p${i}`, { rank: i + 1 }));
    const items = buildShortlist(pool, { focus: "balanced", core: 4, reserve: 3, thisYear: YEAR });
    expect(items.map((i) => i.tier)).toEqual(["core", "core", "core", "core", "reserve", "reserve", "reserve"]);
    const core = items.filter((i) => i.tier === "core");
    expect(core.map((i) => i.score)).toEqual([...core.map((i) => i.score)].sort((a, b) => b - a));
    expect(new Set(items.map((i) => i.paperId)).size).toBe(items.length);
  });

  it("returns fewer items when the pool is small", () => {
    const items = buildShortlist([candidate("a"), candidate("b")], { focus: "balanced", core: 5, reserve: 5, thisYear: YEAR });
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.tier === "core")).toBe(true);
  });

  it("keeps Nigerian and African studies in the mix even when they rank lower", () => {
    const intl = Array.from({ length: 10 }, (_, i) => candidate(`i${i}`, { rank: i + 1, citedByCount: 500 }));
    const local = Array.from({ length: 5 }, (_, i) => candidate(`n${i}`, { rank: 15 + i, citedByCount: 2, nigerian: true, african: true }));
    const items = buildShortlist([...intl, ...local], { focus: "balanced", core: 10, reserve: 0, thisYear: YEAR });
    const localCount = items.filter((i) => i.criteria.includes("nigerian")).length;
    expect(localCount).toBeGreaterThanOrEqual(3);
    expect(items.filter((i) => i.criteria.includes("international")).length).toBeGreaterThanOrEqual(3);
  });

  it("the local focus raises the share of local studies", () => {
    const intl = Array.from({ length: 10 }, (_, i) => candidate(`i${i}`, { rank: i + 1 }));
    const local = Array.from({ length: 10 }, (_, i) => candidate(`n${i}`, { rank: 11 + i, nigerian: true, african: true }));
    const balanced = buildShortlist([...intl, ...local], { focus: "balanced", core: 10, reserve: 0, thisYear: YEAR });
    const focused = buildShortlist([...intl, ...local], { focus: "local", core: 10, reserve: 0, thisYear: YEAR });
    const count = (list: typeof balanced) => list.filter((i) => i.criteria.includes("nigerian")).length;
    expect(count(focused)).toBeGreaterThan(count(balanced));
  });

  it("the recent focus prefers newer papers", () => {
    const old = candidate("old", { year: 2005, rank: 1, citedByCount: 300 });
    const fresh = candidate("new", { year: 2025, rank: 3, citedByCount: 5 });
    expect(buildShortlist([old, fresh], { focus: "recent", core: 1, reserve: 0, thisYear: YEAR })[0].paperId).toBe("new");
  });

  it("the full-text focus prefers papers with a full text", () => {
    const abstract = candidate("abs", { access: "abstract", rank: 1 });
    const full = candidate("full", { access: "full-text", rank: 4 });
    const items = buildShortlist([abstract, full], { focus: "full-text", core: 1, reserve: 1, thisYear: YEAR });
    expect(items[0].paperId).toBe("full");
    expect(items[1].criteria).toContain("abstract-only");
  });
});

describe("reasonFor", () => {
  it("states only stored facts in one sentence", () => {
    const text = reasonFor({
      parts: { relevance: 0.9, recency: 1, citations: 0.6, access: 1 },
      year: 2024,
      citedByCount: 42,
      access: "full-text",
      nigerian: true,
      african: true,
    });
    expect(text).toBe("Closely matches your search, recent (2024), cited 42 times, Nigerian authors; full text available.");
    const thin = reasonFor({ parts: { relevance: 0.3, recency: 0.2, citations: 0, access: 0.25 }, year: null, citedByCount: 0, access: "abstract", nigerian: false, african: false });
    expect(thin).toBe("Relevant to your search; abstract only.");
  });
});
