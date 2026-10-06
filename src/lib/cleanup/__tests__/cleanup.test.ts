import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: {
    export: { findMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
  },
  deleteBlobs: vi.fn(),
  resumeStuckDocuments: vi.fn(),
  lapsePlans: vi.fn(),
  sendRetentionWarnings: vi.fn(),
  deleteLapsedFiles: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("../plan-lapse", () => ({
  lapsePlans: mocks.lapsePlans,
  sendRetentionWarnings: mocks.sendRetentionWarnings,
  deleteLapsedFiles: mocks.deleteLapsedFiles,
}));
vi.mock("../billing-tasks", () => ({
  reconcilePayments: async () => ({ checked: 0 }),
  expireInactiveCoins: async () => ({ expired: 0 }),
  closeGroups: async () => ({ groups: 0 }),
  creditReferrals: async () => ({ credited: 0 }),
  checkLedger: async () => ({ mismatched: 0 }),
}));
vi.mock("@/lib/uploads/blob", () => ({ deleteBlobs: mocks.deleteBlobs }));
vi.mock("@/lib/full-document/runner", () => ({ resumeStuckDocuments: mocks.resumeStuckDocuments }));

import { isAuthorisedCron, runCleanup, CLEANUP_TASKS } from "..";
import { deleteExpiredExports, expiredExportsWhere, storageByUser } from "../exports";
import { GET } from "@/app/api/cron/cleanup/route";

const NOW = new Date("2026-10-10T02:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.$transaction.mockImplementation(async (fn: (tx: typeof mocks.db) => unknown) => fn(mocks.db));
  mocks.db.$executeRaw.mockResolvedValue(1);
  mocks.db.export.deleteMany.mockImplementation(async ({ where }) => ({ count: where.id.in.length }));
  mocks.deleteBlobs.mockResolvedValue(true);
  mocks.resumeStuckDocuments.mockResolvedValue({ retried: 0, failed: 0, continued: 0 });
  mocks.lapsePlans.mockResolvedValue({ lapsed: 0 });
  mocks.sendRetentionWarnings.mockResolvedValue({ sent: 0, failed: 0, skipped: 0 });
  mocks.deleteLapsedFiles.mockResolvedValue({ deleted: 0, users: 0 });
});

describe("cron authorisation", () => {
  it("accepts only the exact bearer secret", () => {
    expect(isAuthorisedCron("Bearer s3cret", "s3cret")).toBe(true);
    expect(isAuthorisedCron("Bearer wrong", "s3cret")).toBe(false);
    expect(isAuthorisedCron("s3cret", "s3cret")).toBe(false);
    expect(isAuthorisedCron(null, "s3cret")).toBe(false);
  });

  it("refuses everything while no secret is configured", () => {
    expect(isAuthorisedCron("Bearer ", "")).toBe(false);
    expect(isAuthorisedCron("Bearer undefined", undefined)).toBe(false);
  });

  it("the route returns 401 without the secret and runs the job with it", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    mocks.db.export.findMany.mockResolvedValue([]);
    const denied = await GET(new Request("http://x/api/cron/cleanup", { headers: { authorization: "Bearer nope" } }));
    expect(denied.status).toBe(401);
    expect(mocks.db.export.findMany).not.toHaveBeenCalled();
    const ok = await GET(new Request("http://x/api/cron/cleanup", { headers: { authorization: "Bearer s3cret" } }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, report: { "expired-exports": { ok: true }, "stuck-full-documents": { ok: true } } });
    expect(mocks.resumeStuckDocuments).toHaveBeenCalledTimes(1);
    expect(mocks.lapsePlans).toHaveBeenCalledTimes(1);
    expect(mocks.sendRetentionWarnings).toHaveBeenCalledTimes(1);
    expect(mocks.deleteLapsedFiles).toHaveBeenCalledTimes(1);
  });
});

describe("expired exports", () => {
  it("selects rows whose expiry has passed", async () => {
    expect(expiredExportsWhere(NOW)).toEqual({ expiresAt: { lte: NOW } });
    mocks.db.export.findMany.mockResolvedValue([]);
    await expect(deleteExpiredExports(NOW)).resolves.toEqual({ deleted: 0, kept: 0, bytesReleased: 0 });
    expect(mocks.db.export.findMany.mock.calls[0][0].where).toEqual({ expiresAt: { lte: NOW } });
    expect(mocks.deleteBlobs).not.toHaveBeenCalled();
  });

  it("deletes blobs first, then rows, releasing only stored bytes per user", async () => {
    const order: string[] = [];
    mocks.db.export.findMany.mockResolvedValue([
      { id: "e1", userId: "u1", blobPath: "exports/u1/a.pdf", bytes: 1000, status: "ready" },
      { id: "e2", userId: "u1", blobPath: "exports/u1/b.pdf", bytes: 500, status: "ready" },
      { id: "e3", userId: "u2", blobPath: null, bytes: 9999, status: "streamed" },
    ]);
    mocks.deleteBlobs.mockImplementation(async () => order.push("blobs") && true);
    mocks.db.export.deleteMany.mockImplementation(async ({ where }) => {
      order.push("rows");
      return { count: where.id.in.length };
    });
    await expect(deleteExpiredExports(NOW)).resolves.toEqual({ deleted: 3, kept: 0, bytesReleased: 1500 });
    expect(order).toEqual(["blobs", "rows"]);
    expect(mocks.deleteBlobs.mock.calls[0][0]).toEqual(["exports/u1/a.pdf", "exports/u1/b.pdf"]);
    expect(mocks.db.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mocks.db.$executeRaw.mock.calls[0][1]).toBe(BigInt(1500));
    expect(mocks.db.$executeRaw.mock.calls[0][2]).toBe("u1");
  });

  it("keeps stored rows for the next run when their blobs could not be deleted", async () => {
    mocks.db.export.findMany.mockResolvedValue([
      { id: "e1", userId: "u1", blobPath: "exports/u1/a.pdf", bytes: 1000, status: "ready" },
      { id: "e3", userId: "u2", blobPath: null, bytes: 10, status: "streamed" },
    ]);
    mocks.deleteBlobs.mockResolvedValue(false);
    await expect(deleteExpiredExports(NOW)).resolves.toEqual({ deleted: 1, kept: 1, bytesReleased: 0 });
    expect(mocks.db.export.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["e3"] } } });
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
  });

  it("sums storage only for stored rows", () => {
    const totals = storageByUser([
      { userId: "a", blobPath: "x", bytes: 5, status: "ready" },
      { userId: "a", blobPath: "y", bytes: 7, status: "ready" },
      { userId: "b", blobPath: null, bytes: 100, status: "streamed" },
    ]);
    expect([...totals]).toEqual([["a", 12]]);
  });
});

describe("runCleanup", () => {
  it("runs every task and isolates failures", async () => {
    const report = await runCleanup(NOW, [
      { name: "boom", run: async () => Promise.reject(new TypeError("x")) },
      { name: "fine", run: async () => ({ n: 1 }) },
    ]);
    expect(report).toEqual({ boom: { ok: false, error: "TypeError" }, fine: { ok: true, result: { n: 1 } } });
    expect(CLEANUP_TASKS.map((t) => t.name)).toContain("expired-exports");
  });
});
