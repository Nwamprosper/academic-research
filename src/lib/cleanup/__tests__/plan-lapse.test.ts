import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = {
    user: { findMany: vi.fn(), update: vi.fn() },
    subscription: { findMany: vi.fn(), updateMany: vi.fn() },
    entitlement: { updateMany: vi.fn(), findFirst: vi.fn() },
    projectFile: { findMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    db,
    cancelSubscription: vi.fn(),
    lockWallet: vi.fn(),
    endMonthlyPool: vi.fn(),
    emailConfigured: vi.fn(),
    sendRetentionEmail: vi.fn(),
    deleteProjectFile: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/billing/flutterwave/client", () => ({ cancelSubscription: mocks.cancelSubscription }));
vi.mock("@/lib/billing/gate", () => ({ lockWallet: mocks.lockWallet, endMonthlyPool: mocks.endMonthlyPool }));
vi.mock("@/lib/email", () => ({ emailConfigured: mocks.emailConfigured, sendRetentionEmail: mocks.sendRetentionEmail }));
vi.mock("@/lib/uploads/service", () => ({ deleteProjectFile: mocks.deleteProjectFile }));

import { deleteLapsedFiles, lapsePlans, sendRetentionWarnings } from "../plan-lapse";

const { db } = mocks;
const NOW = new Date("2026-10-10T02:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(db));
  db.subscription.findMany.mockResolvedValue([]);
  db.entitlement.findFirst.mockResolvedValue(null);
  mocks.cancelSubscription.mockResolvedValue(undefined);
  mocks.emailConfigured.mockReturnValue(true);
  mocks.sendRetentionEmail.mockResolvedValue(undefined);
  mocks.deleteProjectFile.mockResolvedValue(true);
});

describe("lapsePlans", () => {
  it("lapses ended periods and expired grace, and ends their subscriptions", async () => {
    db.user.findMany.mockResolvedValue([
      { id: "ended", planStatus: "active", planRenewsAt: daysAgo(2), graceUntil: null },
      { id: "grace", planStatus: "grace", planRenewsAt: daysAgo(4), graceUntil: daysAgo(0.1) },
      { id: "recent", planStatus: "active", planRenewsAt: daysAgo(0.5), graceUntil: null },
    ]);
    db.subscription.findMany.mockResolvedValue([{ id: "s1", status: "active", processorSubscriptionId: "FLW_1" }]);

    await expect(lapsePlans(NOW)).resolves.toEqual({ lapsed: 2 });
    expect(db.user.update).toHaveBeenCalledTimes(2);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "ended" },
      data: { plan: "free", planStatus: "lapsed", lapsedAt: NOW, planRenewsAt: null, graceUntil: null, retentionNotice: null },
    });
    expect(mocks.cancelSubscription).toHaveBeenCalledWith("FLW_1");
    expect(mocks.endMonthlyPool).toHaveBeenCalledTimes(2);
    expect(db.subscription.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["s1"] } }, data: { status: "expired" } });
  });

  it("keeps the paid tier for someone who also owns a package", async () => {
    db.user.findMany.mockResolvedValue([{ id: "u1", planStatus: "active", planRenewsAt: daysAgo(2), graceUntil: null }]);
    db.entitlement.findFirst.mockResolvedValue({ id: "e1" });
    await expect(lapsePlans(NOW)).resolves.toEqual({ lapsed: 1 });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { plan: "paid", planStatus: "active", planRenewsAt: null, graceUntil: null } });
  });

  it("does not cancel a subscription already cancelled at the processor", async () => {
    db.user.findMany.mockResolvedValue([{ id: "u1", planStatus: "active", planRenewsAt: daysAgo(2), graceUntil: null }]);
    db.subscription.findMany.mockResolvedValue([{ id: "s1", status: "cancelled", processorSubscriptionId: "FLW_1" }]);
    await lapsePlans(NOW);
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
  });
});

describe("sendRetentionWarnings", () => {
  it("sends the 30-day and 7-day warnings once each", async () => {
    db.user.findMany.mockResolvedValue([
      { id: "a", email: "a@x.ng", lapsedAt: daysAgo(31), retentionNotice: null },
      { id: "b", email: "b@x.ng", lapsedAt: daysAgo(54), retentionNotice: 30 },
      { id: "c", email: "c@x.ng", lapsedAt: daysAgo(31), retentionNotice: 30 },
    ]);
    await expect(sendRetentionWarnings(NOW)).resolves.toEqual({ sent: 2, failed: 0, skipped: 0 });
    expect(mocks.sendRetentionEmail).toHaveBeenCalledWith("a@x.ng", 30, expect.any(String), expect.stringContaining("/pricing"));
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "a" }, data: { retentionNotice: 30 } });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "b" }, data: { retentionNotice: 7 } });
  });

  it("does not record a warning that could not be sent", async () => {
    db.user.findMany.mockResolvedValue([{ id: "a", email: "a@x.ng", lapsedAt: daysAgo(31), retentionNotice: null }]);
    mocks.sendRetentionEmail.mockRejectedValue(new Error("down"));
    await expect(sendRetentionWarnings(NOW)).resolves.toEqual({ sent: 0, failed: 1, skipped: 0 });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("skips sending while email is not configured", async () => {
    db.user.findMany.mockResolvedValue([{ id: "a", email: "a@x.ng", lapsedAt: daysAgo(31), retentionNotice: null }]);
    mocks.emailConfigured.mockReturnValue(false);
    await expect(sendRetentionWarnings(NOW)).resolves.toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(mocks.sendRetentionEmail).not.toHaveBeenCalled();
  });
});

describe("deleteLapsedFiles", () => {
  it("deletes uploads 60 days after a lapse", async () => {
    db.user.findMany.mockResolvedValue([
      { id: "old", lapsedAt: daysAgo(61) },
      { id: "new", lapsedAt: daysAgo(59) },
    ]);
    db.projectFile.findMany.mockResolvedValue([{ id: "f1" }, { id: "f2" }]);
    await expect(deleteLapsedFiles(NOW)).resolves.toEqual({ deleted: 2, users: 1 });
    expect(db.projectFile.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.deleteProjectFile).toHaveBeenCalledWith("old", "f1");
    expect(mocks.deleteProjectFile).toHaveBeenCalledWith("old", "f2");
  });
});
