import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { $queryRaw: mocks.queryRaw } }));
vi.mock("../seed", () => ({ ensureHelpContent: vi.fn(async () => {}) }));
vi.mock("../facts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../facts")>()),
  loadHelpFacts: vi.fn(async () => ({ groupMin: "3" })),
}));

import { fillFacts } from "../facts";
import { searchHelp, toTsQuery } from "../service";

beforeEach(() => mocks.queryRaw.mockReset());

describe("Help Centre search", () => {
  it("turns words into a safe prefix query and ignores punctuation", () => {
    expect(toTsQuery("Seat ID?")).toBe("seat:* | id:*");
    expect(toTsQuery("top-up; DROP TABLE")).toBe("topup:* | drop:* | table:*");
    expect(toTsQuery("  ? ")).toBeNull();
  });

  it("returns no results without querying when there is nothing to search", async () => {
    expect(await searchHelp("!!")).toEqual({ articles: [], faq: [] });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("fills live facts into results", async () => {
    mocks.queryRaw.mockResolvedValueOnce([{ slug: "seat-id", title: "Seat ID", answer: "Needs {groupMin} members.", rank: 1 }]).mockResolvedValueOnce([]);
    const out = await searchHelp("seat");
    expect(out.articles).toEqual([{ slug: "seat-id", title: "Seat ID", answer: "Needs 3 members." }]);
    expect(out.faq).toEqual([]);
  });

  it("leaves unknown placeholders visible", () => {
    expect(fillFacts("{missing} and {groupMin}", { groupMin: "3" })).toBe("{missing} and 3");
  });
});
