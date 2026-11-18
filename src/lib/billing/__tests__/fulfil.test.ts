import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  payments: [] as Row[],
  orders: [] as Row[],
  entitlements: [] as Row[],
  credits: [] as Row[],
  users: [] as Row[],
}));

const mocks = vi.hoisted(() => ({
  creditCoins: vi.fn(async () => ({})),
  lockWallet: vi.fn(async () => {}),
  resetMonthlyPool: vi.fn(async () => ({})),
  seatPaid: vi.fn(async () => false),
  recordReferralPurchase: vi.fn(async () => {}),
}));

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      const c = cond as { in?: unknown[] };
      if (c.in) return c.in.includes(row[key]);
    }
    return row[key] === cond;
  });
}

const fakeDb = vi.hoisted(() => {
  const updateMany = (rows: () => Row[]) => async ({ where, data }: { where: Row; data: Row }) => {
    const hit = rows().filter((r) => matches(r, where));
    for (const r of hit) Object.assign(r, data);
    return { count: hit.length };
  };
  const db = {
    payment: {
      findUnique: async ({ where }: { where: Row }) => {
        const p = store.payments.find((r) => r.reference === where.reference);
        return p ? { ...p, order: store.orders.find((o) => o.id === p.orderId) ?? null } : null;
      },
      updateMany: updateMany(() => store.payments),
    },
    order: {
      findUnique: async ({ where }: { where: Row }) => {
        const o = store.orders.find((r) => r.id === where.id);
        return o ? { ...o } : null;
      },
      findUniqueOrThrow: async ({ where }: { where: Row }) => ({ ...store.orders.find((o) => o.id === where.id)! }),
      updateMany: updateMany(() => store.orders),
    },
    entitlement: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: `e${store.entitlements.length + 1}`, ...data };
        store.entitlements.push(row);
        return row;
      },
    },
    walletCredit: {
      create: async ({ data }: { data: Row }) => {
        store.credits.push(data);
        return data;
      },
    },
    user: { update: async ({ data }: { data: Row }) => Object.assign(store.users[0], data) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return db;
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("../gate", () => ({ creditCoins: mocks.creditCoins, lockWallet: mocks.lockWallet, resetMonthlyPool: mocks.resetMonthlyPool }));
vi.mock("@/lib/groups/service", () => ({ seatPaid: mocks.seatPaid }));
vi.mock("@/lib/referrals/service", () => ({ recordReferralPurchase: mocks.recordReferralPurchase }));

import { fulfilOrder, settlePayment } from "../fulfil";

const success = { reference: "ar_ord_1", processor: "paystack" as const, status: "success" as const, amountMinor: 2_010_250, currency: "NGN" };

beforeEach(() => {
  vi.clearAllMocks();
  store.users = [{ id: "u1", plan: "free" }];
  store.orders = [
    {
      id: "o1",
      userId: "u1",
      kind: "bundle",
      status: "pending",
      coins: 11_000,
      creditMinor: 0,
      paidAt: null,
      fulfilledAt: null,
      groupSeatId: null,
      items: [
        { packageId: "siwes", priceMinor: 500_000, coins: 3_500 },
        { packageId: "project", priceMinor: 1_500_000, coins: 7_500 },
      ],
    },
  ];
  store.payments = [{ id: "p1", orderId: "o1", reference: "ar_ord_1", processor: "paystack", status: "pending", amountMinor: 2_010_250, currency: "NGN" }];
  store.entitlements = [];
  store.credits = [];
});

describe("settlePayment and fulfilOrder", () => {
  it("delivers a bundle once, however often the payment is reported", async () => {
    expect(await settlePayment(success)).toMatchObject({ status: "applied", orderId: "o1", kind: "bundle", coins: 11_000 });
    expect(await settlePayment(success)).toMatchObject({ status: "already" });
    expect(await fulfilOrder("o1")).toBeNull();
    expect(mocks.creditCoins).toHaveBeenCalledTimes(2);
    expect(mocks.creditCoins).toHaveBeenCalledWith(expect.anything(), "u1", 3_500, expect.objectContaining({ reason: "purchase", referenceId: "o1", note: "siwes" }));
    expect(store.entitlements.map((e) => e.packageId)).toEqual(["siwes", "project"]);
    expect(store.users[0].plan).toBe("paid");
    expect(store.orders[0]).toMatchObject({ status: "paid" });
    expect(mocks.recordReferralPurchase).toHaveBeenCalledTimes(1);
  });

  it("ignores another processor's or an unknown reference", async () => {
    expect(await settlePayment({ ...success, processor: "flutterwave" })).toEqual({ status: "ignored" });
    expect(await settlePayment({ ...success, reference: "nope" })).toEqual({ status: "ignored" });
    expect(mocks.creditCoins).not.toHaveBeenCalled();
  });

  it("fails an underpayment or a wrong currency and releases held credit once", async () => {
    store.orders[0].creditMinor = 50_000;
    expect(await settlePayment({ ...success, amountMinor: 100 })).toMatchObject({ status: "failed" });
    expect(store.credits).toEqual([{ userId: "u1", amountKobo: 50_000, reason: "adjust", referenceId: "release:o1" }]);
    expect(await settlePayment({ ...success, status: "failed" })).toMatchObject({ status: "failed" });
    expect(store.credits).toHaveLength(1);
    expect(mocks.creditCoins).not.toHaveBeenCalled();
  });

  it("keeps a pending payment pending", async () => {
    expect(await settlePayment({ ...success, status: "pending" })).toMatchObject({ status: "pending" });
    expect(store.payments[0].status).toBe("pending");
  });

  it("delivers a late success after a failure, taking the released credit again", async () => {
    store.orders[0].creditMinor = 50_000;
    await settlePayment({ ...success, status: "abandoned" });
    expect(await settlePayment(success)).toMatchObject({ status: "applied" });
    expect(store.credits.map((c) => c.amountKobo)).toEqual([50_000, -50_000]);
    expect(mocks.creditCoins).toHaveBeenCalledTimes(2);
  });

  it("does not change the tier or credit coins for a group seat", async () => {
    Object.assign(store.orders[0], { kind: "group_seat", items: [{ packageId: "project", priceMinor: 1_500_000, coins: 7_500 }] });
    await settlePayment(success);
    expect(mocks.seatPaid).toHaveBeenCalledTimes(1);
    expect(mocks.creditCoins).not.toHaveBeenCalled();
    expect(store.users[0].plan).toBe("free");
    expect(mocks.recordReferralPurchase).not.toHaveBeenCalled();
  });
});

describe("fixed-price Pro plan", () => {
  const pro = { ...success, processor: "flutterwave" as const, reference: "ar_sub_1", amountMinor: 1_000_000, currency: "NGN" };
  beforeEach(() => {
    store.orders = [{ id: "o2", userId: "u1", kind: "subscription", status: "pending", coins: 8_000, creditMinor: 0, items: [{ packageId: "intl_pro", priceMinor: 1_000_000, coins: 8_000 }] }];
    store.payments = [{ id: "p2", orderId: "o2", reference: "ar_sub_1", processor: "flutterwave", status: "pending", amountMinor: 1_000_000, currency: "NGN" }];
  });

  it.each([
    ["an underpayment", { amountMinor: 999_900 }],
    ["an overpayment", { amountMinor: 1_000_100 }],
    ["a wrong currency", { currency: "USD" }],
  ])("rejects %s and does not activate the plan", async (_name, change) => {
    expect(await settlePayment({ ...pro, ...change })).toMatchObject({ status: "failed" });
    expect(store.payments[0].status).toBe("failed");
    expect(store.entitlements).toHaveLength(0);
    expect(mocks.resetMonthlyPool).not.toHaveBeenCalled();
  });
});
