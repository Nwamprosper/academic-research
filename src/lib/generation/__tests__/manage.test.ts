import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
  const tx = {
    export: { findMany: vi.fn() },
    generation: { deleteMany: vi.fn() },
  };
  return {
    tx,
    db: {
      generation: { updateMany: vi.fn(), findFirst: vi.fn() },
      correctionRound: { count: vi.fn() },
      export: { findMany: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
    deleteBlobs: vi.fn(),
    releaseStorage: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/uploads/blob", () => ({ deleteBlobs: mocks.deleteBlobs }));
vi.mock("@/lib/uploads/storage", () => ({ releaseStorage: mocks.releaseStorage }));

import { deleteOutput, MAX_OUTPUT_TITLE_LENGTH, normaliseOutputTitle, renameOutput } from "../manage";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.generation.findFirst.mockResolvedValue({ id: "g1", status: "complete" });
  mocks.db.correctionRound.count.mockResolvedValue(0);
  mocks.db.export.findMany.mockResolvedValue([]);
  mocks.tx.export.findMany.mockResolvedValue([]);
  mocks.tx.generation.deleteMany.mockResolvedValue({ count: 1 });
  mocks.deleteBlobs.mockResolvedValue(true);
});

describe("output titles", () => {
  it("collapses whitespace, treats empty as the default title and refuses long or non-text values", () => {
    expect(normaliseOutputTitle("  Chapter   two  ")).toBe("Chapter two");
    expect(normaliseOutputTitle("   ")).toBeNull();
    expect(normaliseOutputTitle("x".repeat(MAX_OUTPUT_TITLE_LENGTH + 1))).toBeUndefined();
    expect(normaliseOutputTitle(42)).toBeUndefined();
  });

  it("renames only the user's visible outputs", async () => {
    mocks.db.generation.updateMany.mockResolvedValueOnce({ count: 1 });
    expect(await renameOutput("u1", "g1", "New name")).toEqual({ ok: true });
    const call = mocks.db.generation.updateMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ id: "g1", userId: "u1" });
    expect(call.data).toEqual({ title: "New name" });

    mocks.db.generation.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await renameOutput("u2", "g1", "New name")).toEqual({ ok: false, reason: "not-found" });
    expect(await renameOutput("u1", "g1", 7)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("deleteOutput", () => {
  it("refuses outputs that are still being written or corrected", async () => {
    mocks.db.generation.findFirst.mockResolvedValueOnce({ id: "g1", status: "streaming" });
    expect(await deleteOutput("u1", "g1")).toEqual({ ok: false, reason: "busy" });
    mocks.db.correctionRound.count.mockResolvedValueOnce(1);
    expect(await deleteOutput("u1", "g1")).toEqual({ ok: false, reason: "busy" });
    expect(mocks.tx.generation.deleteMany).not.toHaveBeenCalled();
  });

  it("returns not-found for another user's output", async () => {
    mocks.db.generation.findFirst.mockResolvedValueOnce(null);
    expect(await deleteOutput("u2", "g1")).toEqual({ ok: false, reason: "not-found" });
  });

  it("deletes stored exports first and releases their storage with the delete", async () => {
    mocks.db.export.findMany.mockResolvedValueOnce([{ blobPath: "exports/a.pdf" }, { blobPath: "exports/b.docx" }]);
    mocks.tx.export.findMany.mockResolvedValueOnce([{ bytes: 1000 }, { bytes: 500 }]);
    expect(await deleteOutput("u1", "g1")).toEqual({ ok: true });
    expect(mocks.deleteBlobs).toHaveBeenCalledWith(["exports/a.pdf", "exports/b.docx"], { generationId: "g1" });
    expect(mocks.releaseStorage).toHaveBeenCalledWith(mocks.tx, "u1", 1500);
  });

  it("deletes nothing when the stored exports cannot be removed", async () => {
    mocks.db.export.findMany.mockResolvedValueOnce([{ blobPath: "exports/a.pdf" }]);
    mocks.deleteBlobs.mockResolvedValueOnce(false);
    expect(await deleteOutput("u1", "g1")).toEqual({ ok: false, reason: "failed" });
    expect(mocks.tx.generation.deleteMany).not.toHaveBeenCalled();
  });

  it("does not release storage if the output became busy before the delete", async () => {
    mocks.tx.export.findMany.mockResolvedValueOnce([{ bytes: 1000 }]);
    mocks.tx.generation.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(await deleteOutput("u1", "g1")).toEqual({ ok: false, reason: "busy" });
    expect(mocks.releaseStorage).not.toHaveBeenCalled();
  });
});
