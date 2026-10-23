import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: { project: { findFirst: vi.fn() } } }));
vi.mock("@/lib/db", () => ({ db: mocks.db }));

import { loadSelectedPapers } from "../store";

const paper = (id: string, isRetracted: boolean) => ({ id, title: id, isRetracted });

describe("loadSelectedPapers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("leaves retracted papers out of writing and reports them", async () => {
    mocks.db.project.findFirst.mockResolvedValue({ id: "p1", savedPapers: [{ paper: paper("a", false) }, { paper: paper("b", true) }, { paper: paper("c", false) }] });
    const loaded = await loadSelectedPapers("u1", "p1");
    expect(loaded?.papers.map((p) => p.id)).toEqual(["a", "c"]);
    expect(loaded?.retracted.map((p) => p.id)).toEqual(["b"]);
  });

  it("returns no retracted papers when none are retracted", async () => {
    mocks.db.project.findFirst.mockResolvedValue({ id: "p1", savedPapers: [{ paper: paper("a", false) }] });
    expect((await loadSelectedPapers("u1", "p1"))?.retracted).toEqual([]);
  });
});
