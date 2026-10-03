import { describe, expect, it } from "vitest";
import type { RecentPaper } from "@/lib/academic/recent-research";
import { createFeed, seededRandom, shuffle } from "../showcase-feed";
import { SCIENTISTS } from "../scientists";

const paper = (n: number): RecentPaper => ({
  id: `W${n}`,
  title: `Paper ${n}`,
  authors: "A. Author et al.",
  country: "Ghana",
  date: "2026-09-01",
  field: "Medicine",
  venue: "Journal",
  url: `https://doi.org/10.1/${n}`,
});

describe("shuffle", () => {
  it("is deterministic for a seed and keeps every item", () => {
    const a = shuffle(SCIENTISTS, seededRandom(42)).map((s) => s.name);
    const b = shuffle(SCIENTISTS, seededRandom(42)).map((s) => s.name);
    const c = shuffle(SCIENTISTS, seededRandom(43)).map((s) => s.name);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect([...a].sort()).toEqual(SCIENTISTS.map((s) => s.name).sort());
  });
});

describe("createFeed", () => {
  it("gives a different order for different seeds", () => {
    const first = (seed: number) => createFeed(seed).take(10).map((i) => i.kind === "historical" && i.entry.name);
    expect(first(1)).not.toEqual(first(2));
  });

  it("shows historical entries only until recent papers arrive, then alternates", () => {
    const feed = createFeed(7);
    expect(feed.take(5).every((i) => i.kind === "historical")).toBe(true);
    feed.setRecent([paper(1), paper(2), paper(3)]);
    expect(feed.take(6).map((i) => i.kind)).toEqual(["recent", "historical", "recent", "historical", "recent", "historical"]);
  });

  it("cycles endlessly through both pools with unique keys", () => {
    const feed = createFeed(9);
    feed.setRecent([paper(1), paper(2)]);
    const items = feed.take(400);
    expect(new Set(items.map((i) => i.key)).size).toBe(400);
    const names = new Set(items.flatMap((i) => (i.kind === "historical" ? [i.entry.name] : [])));
    expect(names.size).toBe(SCIENTISTS.length);
  });

  it("falls back to historical entries when the recent pool is empty", () => {
    const feed = createFeed(3);
    feed.setRecent([]);
    expect(feed.take(4).every((i) => i.kind === "historical")).toBe(true);
  });
});
