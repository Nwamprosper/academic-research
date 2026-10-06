import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRICING_DEFAULTS } from "@/lib/billing/defaults";

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  users: [] as Row[],
  referrals: [] as Row[],
  devices: [] as Row[],
  payments: [] as Row[],
  orders: [] as Row[],
  credits: [] as Row[],
}));

const fakeDb = vi.hoisted(() => {
  const db = {
    user: {
      findUnique: async ({ where }: { where: Row }) => store.users.find((u) => (where.id ? u.id === where.id : u.referralCode === where.referralCode)) ?? null,
    },
    referral: {
      findUnique: async ({ where }: { where: Row }) => store.referrals.find((r) => r.referredId === where.referredId) ?? null,
      findMany: async ({ where }: { where: Row }) =>
        store.referrals.filter((r) => r.status === where.status && (r.creditableAt as Date) <= ((where.creditableAt as { lte: Date }).lte)),
      create: async ({ data }: { data: Row }) => {
        const row = { id: `r${store.referrals.length + 1}`, status: "signed_up", commissionKobo: 0, ...data };
        store.referrals.push(row);
        return row;
      },
      update: async ({ where, data }: { where: Row; data: Row }) => Object.assign(store.referrals.find((r) => r.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = store.referrals.filter((r) => r.id === where.id && r.status === where.status);
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
    },
    userDevice: {
      findFirst: async ({ where }: { where: Row }) => store.devices.find((d) => d.userId === where.userId && d.browserId === where.browserId) ?? null,
      findMany: async ({ where }: { where: Row }) => store.devices.filter((d) => d.userId === where.userId && d.browserId != null),
    },
    payment: {
      findFirst: async ({ where }: { where: Row }) =>
        store.payments.find((p) => (where.orderId ? p.orderId === where.orderId : p.userId === where.userId && p.payerFingerprint === where.payerFingerprint)) ?? null,
    },
    order: { findUnique: async ({ where }: { where: Row }) => store.orders.find((o) => o.id === where.id) ?? null },
    walletCredit: {
      create: async ({ data }: { data: Row }) => {
        store.credits.push(data);
        return data;
      },
    },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return db;
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("@/lib/billing/config", () => ({ getPricing: async () => PRICING_DEFAULTS }));

import { attachReferral, creditDueReferrals, normaliseReferralCode, recordReferralPurchase } from "../service";

const order = (over: Row = {}) => ({ id: "o1", userId: "u2", referralCode: null, subtotalMinor: 1_500_000, discountMinor: 0, ...over }) as never;

beforeEach(() => {
  store.users = [
    { id: "u1", referralCode: "K7Q2MZP", phone: "+2348030000001" },
    { id: "u2", referralCode: null, phone: "+2348030000002" },
  ];
  store.referrals = [];
  store.devices = [
    { userId: "u1", browserId: "b1" },
    { userId: "u2", browserId: "b2" },
  ];
  store.payments = [{ orderId: "o1", userId: "u2", status: "success", payerFingerprint: "card-2" }];
  store.orders = [{ id: "o1", status: "paid" }];
  store.credits = [];
});

describe("referral codes", () => {
  it("normalises codes", () => {
    expect(normaliseReferralCode(" k7q-2mzp ")).toBe("K7Q2MZP");
    expect(normaliseReferralCode("ab")).toBeNull();
    expect(normaliseReferralCode(null)).toBeNull();
  });

  it("links once, never to yourself, a shared phone or a shared browser", async () => {
    expect(await attachReferral("u1", "K7Q2MZP")).toBe(false);
    store.users[1].phone = store.users[0].phone;
    expect(await attachReferral("u2", "K7Q2MZP")).toBe(false);
    store.users[1].phone = "+2348030000002";
    expect(await attachReferral("u2", "K7Q2MZP", { deviceId: "b1" })).toBe(false);
    expect(await attachReferral("u2", "nope")).toBe(false);
    expect(await attachReferral("u2", "k7q2mzp", { deviceId: "b2" })).toBe(true);
    expect(await attachReferral("u2", "K7Q2MZP")).toBe(false);
    expect(store.referrals).toHaveLength(1);
  });
});

describe("commission", () => {
  it("records 15% of the price before VAT, creditable after the refund window", async () => {
    await attachReferral("u2", "K7Q2MZP");
    const before = Date.now();
    await recordReferralPurchase(fakeDb as never, order());
    const referral = store.referrals[0];
    expect(referral).toMatchObject({ status: "pending", orderId: "o1", commissionKobo: 225_000 });
    expect((referral.creditableAt as Date).getTime()).toBeGreaterThanOrEqual(before + 7 * 24 * 3600 * 1000);
    await recordReferralPurchase(fakeDb as never, order({ id: "o2" }));
    expect(referral.orderId).toBe("o1");
  });

  it("attaches a code typed at checkout", async () => {
    await recordReferralPurchase(fakeDb as never, order({ referralCode: "K7Q2MZP" }));
    expect(store.referrals[0]).toMatchObject({ referrerId: "u1", status: "pending" });
  });

  it("voids a commission paid with the referrer's card or from the referrer's browser", async () => {
    await attachReferral("u2", "K7Q2MZP");
    store.payments.push({ orderId: "old", userId: "u1", status: "success", payerFingerprint: "card-2" });
    await recordReferralPurchase(fakeDb as never, order());
    expect(store.referrals[0]).toMatchObject({ status: "void", voidReason: "same_card" });

    store.referrals = [];
    store.payments = store.payments.slice(0, 1);
    await attachReferral("u2", "K7Q2MZP");
    store.devices.push({ userId: "u2", browserId: "b1" });
    await recordReferralPurchase(fakeDb as never, order());
    expect(store.referrals[0]).toMatchObject({ status: "void", voidReason: "same_device" });
  });

  it("credits due commissions once and voids refunded orders", async () => {
    const past = new Date(Date.now() - 1000);
    store.referrals = [
      { id: "r1", referrerId: "u1", status: "pending", orderId: "o1", commissionKobo: 225_000, creditableAt: past },
      { id: "r2", referrerId: "u1", status: "pending", orderId: "o9", commissionKobo: 105_000, creditableAt: past },
    ];
    store.orders.push({ id: "o9", status: "refunded" });
    expect(await creditDueReferrals()).toBe(1);
    expect(store.credits).toEqual([{ userId: "u1", amountKobo: 225_000, reason: "referral", referenceId: "r1" }]);
    expect(store.referrals[1]).toMatchObject({ status: "void", voidReason: "refunded" });
    expect(await creditDueReferrals()).toBe(0);
    expect(store.credits).toHaveLength(1);
  });
});
