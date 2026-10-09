import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredReference } from "@/lib/generation/types";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  ensureIngested: vi.fn(),
  buildReferences: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { savedPaper: { findMany: mocks.findMany } } }));
vi.mock("@/lib/generation/store", () => ({ ensureIngested: mocks.ensureIngested }));
vi.mock("@/lib/generation/render", () => ({ buildReferences: mocks.buildReferences }));

import { citedReserve, MAX_RESERVE_SOURCES, reservePapers, withAddedEntries, withReserve } from "../reserve";

const ref = (paperId: string, text: string, basis: StoredReference["basis"] = "pdf"): StoredReference => ({
  paperId,
  inText: paperId,
  text,
  title: text,
  doi: null,
  url: null,
  basis,
  cited: true,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.ensureIngested.mockResolvedValue(undefined);
  mocks.buildReferences.mockImplementation((papers: { paper: { id: string; title: string } }[], cited: Set<string>) =>
    papers.map((p) => ({ ...ref(p.paper.id, p.paper.title), cited: cited.has(p.paper.id) })),
  );
});

describe("reservePapers", () => {
  it("takes only the project's Reserve papers that are not retracted or already sources, oldest first", async () => {
    mocks.findMany.mockResolvedValueOnce([{ paper: { id: "p9" } }, { paper: { id: "p10" } }]);
    const usage: never[] = [];
    const papers = await reservePapers("proj1", ["p1", "p2"], usage);
    expect(papers.map((p) => p.id)).toEqual(["p9", "p10"]);
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { projectId: "proj1", tier: "reserve", paperId: { notIn: ["p1", "p2"] }, paper: { isRetracted: false } },
      orderBy: { createdAt: "asc" },
      take: MAX_RESERVE_SOURCES,
      select: { paper: true },
    });
    expect(mocks.ensureIngested).toHaveBeenCalledWith(papers, { usage });
  });

  it("skips ingestion when there is no Reserve and still returns papers when ingestion fails", async () => {
    expect(await reservePapers("proj1", [], [])).toEqual([]);
    expect(mocks.ensureIngested).not.toHaveBeenCalled();

    mocks.findMany.mockResolvedValueOnce([{ paper: { id: "p9" } }]);
    mocks.ensureIngested.mockRejectedValueOnce(new Error("offline"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await reservePapers("proj1", [], [])).map((p) => p.id)).toEqual(["p9"]);
    warn.mockRestore();
  });
});

describe("withReserve", () => {
  it("appends Reserve papers after the document's sources so existing numbers never shift", () => {
    const base = { paperIds: ["p1", "p2"], fileIds: ["f1"] };
    expect(withReserve(base, ["p9", "p10"])).toEqual({ paperIds: ["p1", "p2", "p9", "p10"], fileIds: ["f1"] });
    expect(withReserve(base, [])).toBe(base);
  });
});

describe("citedReserve", () => {
  const order = { paperIds: ["p1", "p9", "p10"], fileIds: [] };
  const papers = [
    { paper: { id: "p1", title: "Core" } },
    { paper: { id: "p9", title: "Reserve cited" } },
    { paper: { id: "p10", title: "Reserve uncited" } },
  ] as never;

  it("adds only Reserve papers that the section validly cites", () => {
    const report = {
      rows: [
        { valid: true, paperId: "p1" },
        { valid: true, paperId: "p9" },
        { valid: false, paperId: "p10" },
      ],
    } as never;
    const added = citedReserve(report, ["p9", "p10"], order, papers);
    expect(added?.sourceOrder).toBe(order);
    expect(added?.entries.map((e) => e.paperId)).toEqual(["p9"]);
  });

  it("adds nothing and keeps the source order when no Reserve paper is cited", () => {
    const report = { rows: [{ valid: true, paperId: "p1" }] } as never;
    expect(citedReserve(report, ["p9", "p10"], order, papers)).toBeUndefined();
  });
});

describe("withAddedEntries", () => {
  it("merges new references alphabetically, keeps uploads last and never duplicates", () => {
    const entries = [ref("p2", "Okafor, C. (2020)"), ref("f1", "Unpublished document: notes.pdf", "upload")];
    const merged = withAddedEntries(entries, [ref("p9", "Adeyemi, T. (2019)"), ref("p2", "Okafor, C. (2020)")]);
    expect(merged.map((e) => e.paperId)).toEqual(["p9", "p2", "f1"]);
    expect(withAddedEntries(entries, [ref("p2", "Okafor, C. (2020)")])).toBe(entries);
  });
});
