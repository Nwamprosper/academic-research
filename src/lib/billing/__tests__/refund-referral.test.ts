import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({ referrals: [] as Row[], credits: [] as Row[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/groups/service", () => ({ refreshGroup: async () => undefined }));
vi.mock("@/lib/billing/config", () => ({ getPricing: async () => ({ refundWindowDays: 7 }) }));
vi.mock("@/lib/billing/paystack/client", () => ({ refundTransaction: async () => undefined }));
vi.mock("@/lib/billing/flutterwave/client", () => ({ refundTransaction: async () => undefined }));
vi.mock("@/lib/billing/gate", () => ({
  lockWallet: async () => undefined,
  getWallet: async () => ({ state: { balance: 0 } }),
  writeLedger: async () => undefined,
}));
vi.mock("@/lib/db", () => {
  const db = {
    order: {
      findUnique: async () => ({ id: "o1", userId: "buyer", status: "paid", creditMinor: 0, groupSeatId: null, groupId: null, payments: [] }),
      updateMany: async () => ({ count: 1 }),
    },
    payment: { updateMany: async () => ({ count: 1 }) },
    entitlement: { findMany: async () => [], updateMany: async () => ({ count: 0 }), findFirst: async () => null },
    groupSeat: { updateMany: async () => ({ count: 0 }) },
    user: { update: async () => ({}) },
    coinWallet: { update: async () => ({}) },
    referral: {
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = store.referrals.filter((r) => r.id === where.id ? r.status === where.status : r.orderId === where.orderId && (where.status as { in: string[] }).in?.includes(r.status as string));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
      findMany: async ({ where }: { where: Row }) => store.referrals.filter((r) => r.orderId === where.orderId && r.status === where.status),
    },
    walletCredit: { create: async ({ data }: { data: Row }) => void store.credits.push(data) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { db };
});

import { refundOrder } from "../refunds";

describe("refund and referral commission", () => {
  beforeEach(() => {
    store.credits = [];
    store.referrals = [{ id: "r1", referrerId: "ref", orderId: "o1", commissionKobo: 225_000, status: "credited" }];
  });

  it("takes back commission that was already credited, once", async () => {
    expect(await refundOrder("o1", "test")).toMatchObject({ ok: true });
    expect(store.referrals[0]).toMatchObject({ status: "void", voidReason: "refunded" });
    expect(store.credits).toEqual([{ userId: "ref", amountKobo: -225_000, reason: "referral_reversal", referenceId: "r1" }]);
  });

  it("writes no reversal when the commission was still pending", async () => {
    store.referrals = [{ id: "r1", referrerId: "ref", orderId: "o1", commissionKobo: 225_000, status: "pending" }];
    await refundOrder("o1", "test");
    expect(store.referrals[0]).toMatchObject({ status: "void" });
    expect(store.credits).toEqual([]);
  });
});
