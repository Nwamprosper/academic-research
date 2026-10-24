import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: {
    generation: { updateMany: vi.fn(), findFirst: vi.fn() },
    generationSection: { findMany: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
  },
  scheduleGeneration: vi.fn(),
  reserveAction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("../pipeline", () => ({ scheduleGeneration: mocks.scheduleGeneration }));
vi.mock("@/lib/billing/gate", () => ({ reserveAction: mocks.reserveAction }));

import { resumeGeneration } from "../job";
import { loadDoneSections, pendingIndexes } from "../sections";
import { expireStaleGenerations, isStaleGeneration, STALE_MS } from "../stale";

beforeEach(() => vi.clearAllMocks());

describe("resuming a job", () => {
  it("continues the same job without reserving coins again or touching finished sections", async () => {
    mocks.db.generation.updateMany.mockResolvedValue({ count: 1 });
    expect(await resumeGeneration("u1", "g1")).toEqual({ ok: true });
    const call = mocks.db.generation.updateMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ id: "g1", userId: "u1", status: { in: ["paused", "cancelled", "failed"] } });
    expect(call.data).toMatchObject({ status: "pending", attempts: 0 });
    expect(mocks.scheduleGeneration).toHaveBeenCalledWith("g1", "u1");
    expect(mocks.reserveAction).not.toHaveBeenCalled();
    expect(mocks.db.generationSection.deleteMany).not.toHaveBeenCalled();
    expect(mocks.db.generationSection.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a job that is not paused, cancelled or failed", async () => {
    mocks.db.generation.updateMany.mockResolvedValue({ count: 0 });
    mocks.db.generation.findFirst.mockResolvedValue({ id: "g1" });
    expect(await resumeGeneration("u1", "g1")).toEqual({ ok: false, reason: "not-allowed" });
    expect(mocks.scheduleGeneration).not.toHaveBeenCalled();
  });
});

describe("stale jobs", () => {
  it("become paused, not failed, so finished sections can be resumed", async () => {
    mocks.db.generation.updateMany.mockResolvedValue({ count: 2 });
    const now = new Date("2026-10-23T12:00:00Z");
    expect(await expireStaleGenerations(now)).toEqual({ expired: 2, failed: 2 });
    const call = mocks.db.generation.updateMany.mock.calls.at(-1)![0];
    expect(call.data.status).toBe("paused");
    expect(call.data.error).toEqual(expect.any(String));
    expect(call.where.status).toEqual({ in: ["pending", "streaming", "validating"] });
  });

  it("are measured from the last heartbeat, not the last update", () => {
    const now = Date.now();
    const old = new Date(now - STALE_MS - 1000);
    const fresh = new Date(now - 1000);
    expect(isStaleGeneration({ status: "streaming", updatedAt: fresh, lastHeartbeat: old }, now)).toBe(true);
    expect(isStaleGeneration({ status: "streaming", updatedAt: old, lastHeartbeat: fresh }, now)).toBe(false);
    expect(isStaleGeneration({ status: "paused", updatedAt: old, lastHeartbeat: old }, now)).toBe(false);
  });
});

describe("finished sections", () => {
  it("are never written again: only the indexes that are not done are left", async () => {
    expect(pendingIndexes(5, new Set([0, 1, 3]))).toEqual([2, 4]);
    expect(pendingIndexes(3, new Set([0, 1, 2]))).toEqual([]);
    mocks.db.generationSection.findMany.mockResolvedValue([
      { index: 0, sourceKey: "p1", title: "A", content: "text", rawContent: "raw", citations: { rows: [], source: "pdf", cached: false, citedFileIds: [] }, validation: { ok: true } },
    ]);
    const done = await loadDoneSections("g1");
    expect(mocks.db.generationSection.findMany.mock.calls[0][0].where).toEqual({ generationId: "g1", status: "done" });
    expect([...done.keys()]).toEqual([0]);
    expect(pendingIndexes(2, new Set(done.keys()))).toEqual([1]);
  });
});
