import { describe, expect, it } from "vitest";
import {
  choosePopular,
  MIN_DISTINCT_USERS,
  rankOwnTopics,
  rankPlatformTopics,
  relativeShare,
  type PopularItem,
} from "../popular";

const item = (label: string, score = 1): PopularItem => ({ label, query: label, score });

describe("rankPlatformTopics (privacy threshold)", () => {
  it("requires at least 3 distinct users", () => {
    expect(MIN_DISTINCT_USERS).toBe(3);
    const ranked = rankPlatformTopics([
      { key: "malaria vaccine uptake", users: 3, searches: 4 },
      { key: "solar drying of cassava", users: 2, searches: 40 },
      { key: "one person topic", users: 1, searches: 99 },
    ]);
    expect(ranked.map((r) => r.label)).toEqual(["Malaria vaccine uptake"]);
  });

  it("ranks by distinct users, then searches", () => {
    const ranked = rankPlatformTopics([
      { key: "b topic", users: 3, searches: 10 },
      { key: "a topic", users: 5, searches: 5 },
      { key: "c topic", users: 3, searches: 20 },
    ]);
    expect(ranked.map((r) => r.label)).toEqual(["A topic", "C topic", "B topic"]);
    expect(ranked[0].score).toBe(5);
  });

  it("never sums users when spellings collapse into one key (could exceed the true distinct count)", () => {
    const ranked = rankPlatformTopics([
      { key: "Malaria  vaccine uptake.", users: 2, searches: 2 },
      { key: "malaria vaccine uptake", users: 2, searches: 3 },
    ]);
    expect(ranked).toEqual([]);
  });

  it("labels from the normalised key when no aggregate spelling is given", () => {
    const [top] = rankPlatformTopics([{ key: "  CLIMATE   finance in nigeria?? ", users: 4, searches: 4 }]);
    expect(top.label).toBe("Climate finance in nigeria");
  });

  it("uses the most common spelling only when it matches the key (capitals, nothing else)", () => {
    const [a] = rankPlatformTopics([{ key: "climate finance in nigeria", label: "Climate finance in Nigeria", users: 3, searches: 3 }]);
    expect(a.label).toBe("Climate finance in Nigeria");
    const [b] = rankPlatformTopics([{ key: "climate finance in nigeria", label: "something else entirely", users: 3, searches: 3 }]);
    expect(b.label).toBe("Climate finance in nigeria");
  });

  it("drops keys shorter than 3 characters and respects the limit", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ key: `topic ${i}`, users: 3 + i, searches: 1 }));
    expect(rankPlatformTopics([{ key: "ab", users: 9, searches: 9 }, ...rows], 3, 5)).toHaveLength(5);
  });
});

describe("rankOwnTopics", () => {
  it("keeps the user's own capitals", () => {
    expect(rankOwnTopics([{ key: "Climate finance in Nigeria", label: "Climate finance in Nigeria", searches: 2 }])[0].label).toBe(
      "Climate finance in Nigeria",
    );
  });

  it("merges spellings and orders by searches", () => {
    const ranked = rankOwnTopics([
      { key: "Malaria vaccine", searches: 2 },
      { key: "malaria vaccine.", searches: 3 },
      { key: "Cassava", searches: 4 },
    ]);
    expect(ranked).toEqual([
      { label: "Malaria vaccine", query: "Malaria vaccine", score: 5 },
      { label: "Cassava", query: "Cassava", score: 4 },
    ]);
  });
});

describe("choosePopular (fallback)", () => {
  const trending = [item("Trend one", 900), item("Trend two", 800)];

  it("uses platform topics when there are at least 3", () => {
    const platform = [item("A"), item("B"), item("C")];
    expect(choosePopular({ platform, own: [item("Mine")], trending })).toEqual({ source: "platform", items: platform });
  });

  it("falls back to the user's own topics", () => {
    const own = [item("X"), item("Y"), item("Z")];
    expect(choosePopular({ platform: [item("A")], own, trending }).source).toBe("own");
  });

  it("falls back to trending when both are too thin", () => {
    expect(choosePopular({ platform: [item("A")], own: [item("Mine")], trending })).toEqual({ source: "trending", items: trending });
  });

  it("signed out (own = null) goes straight from platform to trending", () => {
    expect(choosePopular({ platform: [], own: null, trending }).source).toBe("trending");
  });

  it("uses a short own list when trending failed, else returns an empty result", () => {
    expect(choosePopular({ platform: [], own: [item("Mine")], trending: [] })).toEqual({ source: "own", items: [item("Mine")] });
    expect(choosePopular({ platform: [], own: null, trending: [] }).items).toEqual([]);
  });
});

describe("relativeShare", () => {
  it("is relative to the top item with a visible minimum", () => {
    expect(relativeShare(10, 10)).toBe(100);
    expect(relativeShare(5, 10)).toBe(50);
    expect(relativeShare(0, 10)).toBe(8);
    expect(relativeShare(3, 0)).toBe(0);
  });
});
