import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { PRICING_DEFAULTS } from "@/lib/billing/defaults";
import { can } from "@/lib/admin/permissions";

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  withdrawals: [] as Row[],
  credits: [] as Row[],
  audits: [] as Row[],
  emails: [] as { to: string; subject: string; text: string }[],
  pricing: {} as Record<string, unknown>,
  hideOpenOnce: false,
}));

const isOpen = (w: Row) => w.status === "pending" || w.status === "approved";
const match = (w: Row, where: Row) =>
  Object.entries(where).every(([k, v]) => {
    if (k === "status" && v && typeof v === "object") return ((v as { in: string[] }).in).includes(w.status as string);
    if (k === "userId_idempotencyKey") return w.userId === (v as Row).userId && w.idempotencyKey === (v as Row).idempotencyKey;
    return w[k] === v;
  });

const fakeDb = vi.hoisted(() => {
  const db = {
    withdrawal: {
      findUnique: async ({ where }: { where: Row }) => store.withdrawals.find((w) => match(w, where)) ?? null,
      findFirst: async ({ where }: { where: Row }) => {
        if (store.hideOpenOnce) {
          store.hideOpenOnce = false;
          return null;
        }
        return store.withdrawals.find((w) => match(w, where)) ?? null;
      },
      findMany: async ({ where }: { where: Row }) => store.withdrawals.filter((w) => match(w, where)),
      create: async ({ data }: { data: Row }) => {
        // The partial unique index: one open request per user.
        if (store.withdrawals.some((w) => w.userId === data.userId && isOpen(w))) {
          throw new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "test" });
        }
        const row = { id: `w${store.withdrawals.length + 1}`, status: "pending", requestedAt: new Date(), paidAt: null, payoutReference: null, rejectReason: null, ...data };
        store.withdrawals.push(row);
        return row;
      },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = store.withdrawals.filter((w) => match(w, where));
        hit.forEach((w) => Object.assign(w, data));
        return { count: hit.length };
      },
    },
    walletCredit: {
      create: async ({ data }: { data: Row }) => {
        store.credits.push({ id: `c${store.credits.length + 1}`, ...data });
        return data;
      },
      groupBy: async ({ where }: { where: Row }) => {
        const mine = store.credits.filter((c) => c.userId === where.userId);
        return [...new Set(mine.map((c) => c.reason as string))].map((reason) => ({
          reason,
          _sum: { amountKobo: mine.filter((c) => c.reason === reason).reduce((a, c) => a + (c.amountKobo as number), 0) },
        }));
      },
    },
    user: { findUnique: async () => ({ email: "student@example.com" }) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return db;
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("@/lib/billing/config", () => ({ getPricing: async () => ({ ...PRICING_DEFAULTS, ...store.pricing }) }));
vi.mock("@/lib/admin/audit", () => ({ recordAudit: async (_admin: unknown, input: Row) => void store.audits.push(input) }));
vi.mock("@/lib/email", () => ({
  emailConfigured: () => true,
  sendPlainEmail: async (to: string, subject: string, text: string) => void store.emails.push({ to, subject, text }),
}));

import {
  approveWithdrawal,
  listUserWithdrawals,
  markWithdrawalPaid,
  parseNairaToKobo,
  rejectWithdrawal,
  requestWithdrawal,
  revealWithdrawalAccount,
  withdrawableKobo,
} from "../service";

const admin = { id: "a1", email: "owner@example.com" };
const ACCOUNT = "0123456789";
const form = (over: Partial<Parameters<typeof requestWithdrawal>[1]> = {}) => ({
  amountKobo: 500_000,
  bankName: "Access Bank",
  accountNumber: ACCOUNT,
  accountName: "Ada Obi",
  idempotencyKey: "key-12345678",
  ...over,
});
const credit = (amountKobo: number, reason: string, userId = "u1") => store.credits.push({ userId, amountKobo, reason });
const balance = () => store.credits.filter((c) => c.userId === "u1").reduce((a, c) => a + (c.amountKobo as number), 0);

beforeEach(() => {
  store.withdrawals = [];
  store.credits = [];
  store.audits = [];
  store.emails = [];
  store.pricing = {};
  store.hideOpenOnce = false;
  credit(1_200_000, "referral");
});

describe("requesting a withdrawal", () => {
  it("rejects bad input: amount, minimum, bank, account number and name", async () => {
    expect(await requestWithdrawal("u1", form({ amountKobo: 0 }))).toEqual({ ok: false, error: "AMOUNT" });
    expect(await requestWithdrawal("u1", form({ amountKobo: 1.5 }))).toEqual({ ok: false, error: "AMOUNT" });
    expect(await requestWithdrawal("u1", form({ amountKobo: 499_999 }))).toEqual({ ok: false, error: "MINIMUM" });
    expect(await requestWithdrawal("u1", form({ bankName: "Not A Bank" }))).toEqual({ ok: false, error: "BANK" });
    expect(await requestWithdrawal("u1", form({ accountNumber: "12345" }))).toEqual({ ok: false, error: "ACCOUNT_NUMBER" });
    expect(await requestWithdrawal("u1", form({ accountNumber: "01234567890" }))).toEqual({ ok: false, error: "ACCOUNT_NUMBER" });
    expect(await requestWithdrawal("u1", form({ accountNumber: "01234abcde" }))).toEqual({ ok: false, error: "ACCOUNT_NUMBER" });
    expect(await requestWithdrawal("u1", form({ accountName: " " }))).toEqual({ ok: false, error: "ACCOUNT_NAME" });
    expect(store.withdrawals).toHaveLength(0);
    expect(store.credits).toHaveLength(1);
  });

  it("uses the editable minimum", async () => {
    store.pricing = { payoutMinimumKobo: 1_000_000 };
    expect(await requestWithdrawal("u1", form({ amountKobo: 500_000 }))).toEqual({ ok: false, error: "MINIMUM" });
    expect(await requestWithdrawal("u1", form({ amountKobo: 1_000_000 }))).toMatchObject({ ok: true });
  });

  it("refuses more than the cleared credit (pending commission is not in the wallet)", async () => {
    expect(await requestWithdrawal("u1", form({ amountKobo: 1_200_100 }))).toEqual({ ok: false, error: "INSUFFICIENT" });
    expect(await requestWithdrawal("u2", form())).toEqual({ ok: false, error: "INSUFFICIENT" });
  });

  it("reserves the amount with a negative ledger row and stores the number only on the request", async () => {
    const result = await requestWithdrawal("u1", form());
    expect(result).toMatchObject({ ok: true, created: true });
    expect(store.credits.at(-1)).toMatchObject({ userId: "u1", amountKobo: -500_000, reason: "payout", referenceId: "w1" });
    expect(balance()).toBe(700_000);
    expect(store.withdrawals[0]).toMatchObject({ status: "pending", accountNumber: ACCOUNT, accountLast4: "6789" });
    expect(await withdrawableKobo("u1")).toBe(700_000);
  });

  it("allows one open request: a second is blocked until the first is paid or rejected", async () => {
    await requestWithdrawal("u1", form());
    expect(await requestWithdrawal("u1", form({ idempotencyKey: "key-other-123" }))).toEqual({ ok: false, error: "OPEN_REQUEST" });
    await approveWithdrawal(admin, "w1");
    expect(await requestWithdrawal("u1", form({ idempotencyKey: "key-other-123" }))).toEqual({ ok: false, error: "OPEN_REQUEST" });
    await markWithdrawalPaid(admin, "w1", "REF-1");
    expect(await requestWithdrawal("u1", form({ idempotencyKey: "key-other-123", amountKobo: 600_000 }))).toMatchObject({ ok: true });
  });

  it("creates one request for a double click (same key, even in parallel)", async () => {
    const [a, b] = await Promise.all([requestWithdrawal("u1", form()), requestWithdrawal("u1", form())]);
    expect(a.ok && b.ok).toBe(true);
    expect(store.withdrawals).toHaveLength(1);
    expect(store.credits.filter((c) => c.reason === "payout")).toHaveLength(1);
    expect(balance()).toBe(700_000);
  });

  it("holds against a race that slips past the open check (the unique index refuses the second row)", async () => {
    await requestWithdrawal("u1", form());
    store.hideOpenOnce = true;
    expect(await requestWithdrawal("u1", form({ idempotencyKey: "key-race-1234" }))).toEqual({ ok: false, error: "OPEN_REQUEST" });
    expect(store.withdrawals).toHaveLength(1);
  });

  it("emails the user and never includes the account number", async () => {
    await requestWithdrawal("u1", form());
    expect(store.emails).toHaveLength(1);
    expect(store.emails[0].to).toBe("student@example.com");
    expect(JSON.stringify(store.emails)).not.toContain(ACCOUNT);
  });
});

describe("what can be withdrawn", () => {
  it("is referral commission only: goodwill and refund credit stay on the platform", async () => {
    store.credits = [];
    credit(300_000, "referral");
    credit(900_000, "adjust");
    expect(await withdrawableKobo("u1")).toBe(300_000);
    expect(await requestWithdrawal("u1", form({ amountKobo: 500_000 }))).toEqual({ ok: false, error: "INSUFFICIENT" });
  });

  it("is capped by what is left after spending at checkout", async () => {
    credit(-1_000_000, "purchase");
    expect(await withdrawableKobo("u1")).toBe(200_000);
  });

  it("can include all wallet credit when the admin turns the setting off", async () => {
    store.credits = [];
    credit(300_000, "referral");
    credit(900_000, "adjust");
    store.pricing = { payoutReferralOnly: false };
    expect(await withdrawableKobo("u1")).toBe(1_200_000);
  });

  it("removes reversed commission from the withdrawable balance", async () => {
    store.credits = [];
    credit(300_000, "referral");
    credit(-300_000, "referral_reversal");
    expect(await withdrawableKobo("u1")).toBe(0);
  });

  it("counts earlier withdrawals against the commission", async () => {
    await requestWithdrawal("u1", form({ amountKobo: 700_000 }));
    await markWithdrawalPaid(admin, "w1", null);
    expect(await withdrawableKobo("u1")).toBe(500_000);
  });
});

describe("admin decisions", () => {
  beforeEach(async () => {
    await requestWithdrawal("u1", form());
    store.emails = [];
  });

  it("approves once, writes an audit row and emails", async () => {
    expect(await approveWithdrawal(admin, "w1")).toMatchObject({ ok: true });
    expect(store.withdrawals[0]).toMatchObject({ status: "approved", decidedBy: "a1" });
    expect(await approveWithdrawal(admin, "w1")).toEqual({ ok: false, error: "BAD_STATE" });
    expect(store.audits.map((a) => a.action)).toEqual(["withdrawal.approve"]);
    expect(store.emails).toHaveLength(1);
  });

  it("rejects with a reason, returns the money through the ledger and allows a new request", async () => {
    expect(await rejectWithdrawal(admin, "w1", "ab")).toEqual({ ok: false, error: "REASON" });
    expect(balance()).toBe(700_000);
    expect(await rejectWithdrawal(admin, "w1", "Account name does not match")).toMatchObject({ ok: true });
    expect(store.credits.at(-1)).toMatchObject({ amountKobo: 500_000, reason: "payout_return", referenceId: "w1" });
    expect(balance()).toBe(1_200_000);
    expect(store.withdrawals[0]).toMatchObject({ status: "rejected", rejectReason: "Account name does not match" });
    expect(store.audits.at(-1)).toMatchObject({ action: "withdrawal.reject", reason: "Account name does not match" });
    expect(store.emails[0].text).toContain("Account name does not match");
    expect(await requestWithdrawal("u1", form({ idempotencyKey: "key-new-12345" }))).toMatchObject({ ok: true });
  });

  it("returns the money when an approved request is rejected, and only once", async () => {
    await approveWithdrawal(admin, "w1");
    expect(await rejectWithdrawal(admin, "w1", "Could not pay")).toMatchObject({ ok: true });
    expect(await rejectWithdrawal(admin, "w1", "Could not pay")).toEqual({ ok: false, error: "BAD_STATE" });
    expect(store.credits.filter((c) => c.reason === "payout_return")).toHaveLength(1);
  });

  it("marks paid with a date and reference, adds no ledger row, and is final", async () => {
    const before = store.credits.length;
    expect(await markWithdrawalPaid(admin, "w1", "  TRF-2026-77 ")).toMatchObject({ ok: true });
    expect(store.credits).toHaveLength(before);
    expect(store.withdrawals[0]).toMatchObject({ status: "paid", payoutReference: "TRF-2026-77" });
    expect(store.withdrawals[0].paidAt).toBeInstanceOf(Date);
    expect(await markWithdrawalPaid(admin, "w1", null)).toEqual({ ok: false, error: "BAD_STATE" });
    expect(await rejectWithdrawal(admin, "w1", "Too late")).toEqual({ ok: false, error: "BAD_STATE" });
    expect(store.audits.at(-1)).toMatchObject({ action: "withdrawal.paid", targetId: "w1" });
    expect(store.emails[0].text).toContain("TRF-2026-77");
  });

  it("reports an unknown request", async () => {
    expect(await approveWithdrawal(admin, "nope")).toEqual({ ok: false, error: "NOT_FOUND" });
  });

  it("audits every view of the full account number", async () => {
    expect(await revealWithdrawalAccount(admin, "w1")).toMatchObject({ accountNumber: ACCOUNT });
    expect(store.audits.at(-1)).toMatchObject({ action: "withdrawal.view_account", targetId: "w1" });
    expect(JSON.stringify(store.audits)).not.toContain(ACCOUNT);
    expect(await revealWithdrawalAccount(admin, "nope")).toBeNull();
  });
});

describe("what the user sees", () => {
  it("lists requests with the last four digits only", async () => {
    await requestWithdrawal("u1", form());
    const [item] = await listUserWithdrawals("u1");
    expect(item).toMatchObject({ status: "pending", accountLast4: "6789" });
    expect(JSON.stringify(item)).not.toContain(ACCOUNT);
    expect(Object.keys(item)).not.toContain("accountNumber");
  });
});

describe("boundaries, isolation and safety", () => {
  it("blocks NGN 4,999 and allows NGN 5,000 exactly", async () => {
    expect(await requestWithdrawal("u1", form({ amountKobo: 499_900 }))).toEqual({ ok: false, error: "MINIMUM" });
    expect(await requestWithdrawal("u1", form({ amountKobo: 500_000 }))).toMatchObject({ ok: true });
  });

  it("lets only one of two parallel requests with different keys through, so the wallet cannot be overdrawn", async () => {
    const results = await Promise.all([
      requestWithdrawal("u1", form({ amountKobo: 1_000_000, idempotencyKey: "key-aaaaaaaa" })),
      requestWithdrawal("u1", form({ amountKobo: 1_000_000, idempotencyKey: "key-bbbbbbbb" })),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(store.withdrawals).toHaveLength(1);
    expect(balance()).toBe(200_000);
  });

  it("never touches another user's balance", async () => {
    credit(900_000, "referral", "u2");
    expect(await requestWithdrawal("u2", form({ amountKobo: 900_000 }))).toMatchObject({ ok: true });
    expect(balance()).toBe(1_200_000);
    expect(store.credits.filter((c) => c.reason === "payout")).toEqual([expect.objectContaining({ userId: "u2", amountKobo: -900_000 })]);
    expect(await withdrawableKobo("u1")).toBe(1_200_000);
  });

  it("has no path that edits bank details after submit and no automatic payout", async () => {
    const service = await import("../service");
    expect(Object.keys(service).filter((k) => /^(update|edit|change|set)/i.test(k))).toEqual([]);
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../service.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/paystack|flutterwave|transfer|fetch\(/i);
    expect(source.match(/withdrawal\.update\b/g) ?? []).toHaveLength(0);
  });
});

describe("helpers and permissions", () => {
  it("parses naira to whole kobo", () => {
    expect(parseNairaToKobo("5000")).toBe(500_000);
    expect(parseNairaToKobo("5,000.5")).toBe(500_050);
    expect(parseNairaToKobo("5000.555")).toBeNull();
    expect(parseNairaToKobo("-5")).toBeNull();
    expect(parseNairaToKobo("abc")).toBeNull();
    expect(parseNairaToKobo("0")).toBeNull();
  });

  it("limits the queue to the money permission (owner and finance, not support or viewer)", () => {
    expect(can("owner", "money")).toBe(true);
    expect(can("finance", "money")).toBe(true);
    expect(can("support", "money")).toBe(false);
    expect(can("viewer", "money")).toBe(false);
  });
});
