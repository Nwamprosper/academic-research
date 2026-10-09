import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: {
    project: { findFirst: vi.fn() },
    searchHit: { findMany: vi.fn() },
    paper: { findMany: vi.fn(), update: vi.fn() },
    paperShortlist: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    savedPaper: { count: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(),
  },
  fetchPaperFacts: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/academic/openalex", () => ({ fetchPaperFacts: mocks.fetchPaperFacts }));

import { approveShortlist, cancelShortlist, proposeShortlist, ShortlistError } from "../shortlist";

function paper(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    openalexId: `W${id}`,
    title: `Paper ${id}`,
    authors: [{ name: "Ada Okafor" }],
    year: 2023,
    venue: null,
    abstract: "A".repeat(300),
    citedByCount: 5,
    isOpenAccess: true,
    oaPdfUrl: "https://example.org/a.pdf",
    isRetracted: false,
    authorCountries: [],
    document: null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.project.findFirst.mockResolvedValue({ projectType: "seminar-paper", savedPapers: [] });
  mocks.db.paperShortlist.create.mockResolvedValue({ id: "s1" });
  mocks.fetchPaperFacts.mockResolvedValue([]);
});

describe("proposeShortlist", () => {
  it("never offers retracted papers or papers with no readable text", async () => {
    mocks.db.searchHit.findMany.mockResolvedValue(["ok", "retracted", "notext", "thin", "failed"].map((id, i) => ({ paperId: id, rank: i + 1 })));
    mocks.db.paper.findMany.mockResolvedValue([
      paper("ok"),
      paper("retracted"),
      paper("notext", { document: { source: "abstract", status: "no_text" } }),
      paper("thin", { oaPdfUrl: null, isOpenAccess: false, abstract: "short" }),
      paper("failed", { document: { source: "pdf", status: "failed" } }),
    ]);
    mocks.fetchPaperFacts.mockResolvedValue([{ openalexId: "Wretracted", isRetracted: true, authorCountries: [] }]);

    const result = await proposeShortlist("u1", "proj", "balanced");
    expect(result.items.map((i) => i.paperId)).toEqual(["ok"]);
    expect(mocks.db.paper.update).toHaveBeenCalledWith({ where: { id: "retracted" }, data: { isRetracted: true, authorCountries: [] } });
    expect(mocks.db.paperShortlist.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ focus: "balanced" }) }));
  });

  it("uses the stored retraction flag when OpenAlex cannot be reached", async () => {
    mocks.db.searchHit.findMany.mockResolvedValue([{ paperId: "a", rank: 1 }, { paperId: "b", rank: 2 }]);
    mocks.db.paper.findMany.mockResolvedValue([paper("a"), paper("b", { isRetracted: true })]);
    mocks.fetchPaperFacts.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await proposeShortlist("u1", "proj", "balanced");
    expect(result.items.map((i) => i.paperId)).toEqual(["a"]);
  });

  it("marks Nigerian studies from the author countries", async () => {
    mocks.db.searchHit.findMany.mockResolvedValue([{ paperId: "ng", rank: 1 }]);
    mocks.db.paper.findMany.mockResolvedValue([paper("ng", { authorCountries: ["NG", "GB"] })]);
    const result = await proposeShortlist("u1", "proj", "local");
    expect(result.items[0].criteria).toContain("nigerian");
  });
});

describe("approveShortlist", () => {
  const items = [
    { paperId: "a", tier: "core", score: 0.9, reason: "Reason a.", criteria: [] },
    { paperId: "b", tier: "reserve", score: 0.5, reason: "Reason b.", criteria: [] },
  ];

  it("saves only offered papers with their tier and logs the approval", async () => {
    mocks.db.paperShortlist.findFirst.mockResolvedValue({ id: "s1", projectId: "proj", status: "proposed", items });
    mocks.db.savedPaper.count.mockResolvedValue(0);
    mocks.db.savedPaper.upsert.mockImplementation((args) => args);
    mocks.db.paperShortlist.update.mockImplementation((args) => args);

    const result = await approveShortlist("u1", "s1", ["a", "intruder"], ["b"]);
    expect(result).toEqual({ projectId: "proj", core: 1, reserve: 1 });
    const ops = mocks.db.$transaction.mock.calls[0][0];
    expect(ops).toHaveLength(3);
    expect(mocks.db.savedPaper.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { projectId: "proj", paperId: "a", tier: "core", reason: "Reason a." } }));
    expect(mocks.db.savedPaper.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { tier: "reserve", reason: "Reason b." } }));
    expect(mocks.db.paperShortlist.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "approved", approved: { core: ["a"], reserve: ["b"] } }) }),
    );
  });

  it("refuses a shortlist that was already decided", async () => {
    mocks.db.paperShortlist.findFirst.mockResolvedValue({ id: "s1", projectId: "proj", status: "cancelled", items });
    await expect(approveShortlist("u1", "s1", ["a"], [])).rejects.toBeInstanceOf(ShortlistError);
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
  });

  it("keeps the Core total within 20 papers", async () => {
    mocks.db.paperShortlist.findFirst.mockResolvedValue({ id: "s1", projectId: "proj", status: "proposed", items });
    mocks.db.savedPaper.count.mockResolvedValue(20);
    await expect(approveShortlist("u1", "s1", ["a"], [])).rejects.toBeInstanceOf(ShortlistError);
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
  });
});

describe("cancelShortlist", () => {
  it("only marks the shortlist cancelled; no paper is touched", async () => {
    await cancelShortlist("u1", "s1");
    expect(mocks.db.paperShortlist.updateMany).toHaveBeenCalledWith({
      where: { id: "s1", userId: "u1", status: "proposed" },
      data: { status: "cancelled", decidedAt: expect.any(Date) },
    });
    expect(mocks.db.savedPaper.upsert).not.toHaveBeenCalled();
    expect(mocks.db.savedPaper.updateMany).not.toHaveBeenCalled();
  });
});
