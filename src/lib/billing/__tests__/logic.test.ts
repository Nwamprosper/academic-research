import { describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "../defaults";
import {
  addMonths,
  applyCharge,
  checkTopicLimit,
  checkUpload,
  evaluateAction,
  exportFormatsOf,
  nextDailyRefill,
  nextWeeklyTopUp,
  refreshWallet,
  resetDayKey,
  resetWeekKey,
  summariseWallet,
  weeklyTopUpDue,
  weeklyTopUpEligible,
  type GateInput,
  type PlanLimits,
  type WalletState,
} from "../logic";
import { meterTone, remainingShare } from "../types";

const free = PLAN_DEFAULTS.free as PlanLimits;
const student = PLAN_DEFAULTS.student as PlanLimits;
const pro = PLAN_DEFAULTS.pro as PlanLimits;

function wallet(overrides: Partial<WalletState> = {}): WalletState {
  return {
    plan: "student",
    dailyBalance: 80,
    monthBalance: 500,
    freeBalance: 0,
    spentToday: 0,
    spentMonth: 0,
    spentTotal: 0,
    lastDailyRefillAt: new Date("2026-10-03T10:00:00Z"),
    monthResetAt: new Date("2026-11-03T10:00:00Z"),
    freeGranted: false,
    lastWeeklyTopUpAt: null,
    ...overrides,
  };
}

const verified = { emailVerified: true, planStatus: "active", freeDocumentType: null };

function gate(overrides: Partial<GateInput>): ReturnType<typeof evaluateAction> {
  return evaluateAction({ action: "qa", cost: 5, plan: student, wallet: wallet(), user: verified, ...overrides });
}

describe("WAT day boundaries", () => {
  it("uses the Lagos calendar day (UTC+1)", () => {
    expect(resetDayKey(new Date("2026-10-03T22:59:00Z"))).toBe("2026-10-03");
    expect(resetDayKey(new Date("2026-10-03T23:00:00Z"))).toBe("2026-10-04");
  });

  it("computes the next refill at midnight WAT", () => {
    expect(nextDailyRefill(new Date("2026-10-03T10:00:00Z")).toISOString()).toBe("2026-10-03T23:00:00.000Z");
    expect(nextDailyRefill(new Date("2026-10-03T23:30:00Z")).toISOString()).toBe("2026-10-04T23:00:00.000Z");
  });

  it("adds months and clamps to shorter months", () => {
    expect(addMonths(new Date("2026-01-31T12:00:00Z"), 1).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(addMonths(new Date("2026-10-03T12:00:00Z"), 1).toISOString()).toBe("2026-11-03T12:00:00.000Z");
  });
});

describe("refreshWallet", () => {
  it("refills the daily cap after WAT midnight but not before", () => {
    const spent = wallet({ dailyBalance: 10, spentToday: 70, lastDailyRefillAt: new Date("2026-10-03T08:00:00Z") });
    const sameDay = refreshWallet(spent, student, new Date("2026-10-03T22:59:00Z"));
    expect(sameDay.changed).toBe(false);
    expect(sameDay.wallet.dailyBalance).toBe(10);

    const nextDay = refreshWallet(spent, student, new Date("2026-10-03T23:00:00Z"));
    expect(nextDay.wallet.dailyBalance).toBe(80);
    expect(nextDay.wallet.spentToday).toBe(0);
    expect(nextDay.grants).toEqual([{ action: "refill", coins: 70, note: "daily" }]);
  });

  it("does not refill the monthly pool with the daily cap", () => {
    const low = wallet({ dailyBalance: 0, monthBalance: 20, lastDailyRefillAt: new Date("2026-10-02T08:00:00Z") });
    const next = refreshWallet(low, student, new Date("2026-10-03T08:00:00Z")).wallet;
    expect(next.dailyBalance).toBe(80);
    expect(next.monthBalance).toBe(20);
  });

  it("resets the monthly pool once monthResetAt has passed", () => {
    const low = wallet({ monthBalance: 15, spentMonth: 485, monthResetAt: new Date("2026-11-03T10:00:00Z") });
    const next = refreshWallet(low, student, new Date("2026-11-03T10:00:01Z"));
    expect(next.wallet.monthBalance).toBe(500);
    expect(next.wallet.spentMonth).toBe(0);
    expect(next.wallet.monthResetAt?.toISOString()).toBe("2026-12-03T10:00:00.000Z");
    expect(next.grants.some((g) => g.action === "reset" && g.coins === 485)).toBe(true);
  });

  it("grants the free coins exactly once", () => {
    const fresh = wallet({ plan: "", dailyBalance: 0, monthBalance: 0, freeBalance: 0, freeGranted: false });
    const first = refreshWallet(fresh, free, new Date());
    expect(first.wallet.freeBalance).toBe(60);
    expect(first.wallet.freeGranted).toBe(true);
    const second = refreshWallet({ ...first.wallet, freeBalance: 5 }, free, new Date());
    expect(second.wallet.freeBalance).toBe(5);
    expect(second.changed).toBe(false);
  });

  it("provisions daily and monthly coins when a user moves to a paid plan", () => {
    const now = new Date("2026-10-03T12:00:00Z");
    const next = refreshWallet(wallet({ plan: "free", freeBalance: 25, freeGranted: true }), pro, now).wallet;
    expect(next).toMatchObject({ plan: "pro", dailyBalance: 250, monthBalance: 2000, freeBalance: 25 });
    expect(next.monthResetAt?.toISOString()).toBe("2026-11-03T12:00:00.000Z");
  });

  it("keeps the spent free allowance after a downgrade to Free", () => {
    const next = refreshWallet(wallet({ plan: "student", freeBalance: 0, freeGranted: true }), free, new Date()).wallet;
    expect(next).toMatchObject({ plan: "free", freeBalance: 0, dailyBalance: 0, monthBalance: 0 });
  });
});

describe("weekly top-up (Free)", () => {
  // 2026-10-05 is a Monday; WAT midnight is 23:00 UTC the day before.
  const signup = new Date("2026-10-01T09:00:00Z");
  const granted = (overrides: Partial<WalletState> = {}) =>
    wallet({ plan: "free", dailyBalance: 0, monthBalance: 0, freeBalance: 20, freeGranted: true, lastWeeklyTopUpAt: signup, ...overrides });

  it("uses Monday as the WAT week key", () => {
    expect(resetWeekKey(new Date("2026-10-04T22:59:00Z"))).toBe("2026-09-28");
    expect(resetWeekKey(new Date("2026-10-04T23:00:00Z"))).toBe("2026-10-05");
    expect(nextWeeklyTopUp(new Date("2026-10-01T09:00:00Z")).toISOString()).toBe("2026-10-04T23:00:00.000Z");
  });

  it("starts the week clock with the signup grant", () => {
    const fresh = wallet({ plan: "", dailyBalance: 0, monthBalance: 0, freeBalance: 0, freeGranted: false });
    const first = refreshWallet(fresh, free, signup, { weeklyTopUpEligible: true });
    expect(first.wallet.freeBalance).toBe(60);
    expect(first.grants).toEqual([{ action: "grant", coins: 60, note: "free" }]);
    expect(weeklyTopUpDue(first.wallet, free, new Date("2026-10-03T12:00:00Z"))).toBe(false);
  });

  it("adds 15 coins once per week when eligible", () => {
    const monday = new Date("2026-10-05T08:00:00Z");
    const next = refreshWallet(granted(), free, monday, { weeklyTopUpEligible: true });
    expect(next.wallet.freeBalance).toBe(35);
    expect(next.grants).toEqual([{ action: "top-up", coins: 15, note: "weekly" }]);
    const again = refreshWallet(next.wallet, free, new Date("2026-10-08T08:00:00Z"), { weeklyTopUpEligible: true });
    expect(again.changed).toBe(false);
    expect(again.wallet.freeBalance).toBe(35);
  });

  it("never tops up above the cap of 100", () => {
    const monday = new Date("2026-10-05T08:00:00Z");
    expect(refreshWallet(granted({ freeBalance: 92 }), free, monday, { weeklyTopUpEligible: true }).wallet.freeBalance).toBe(100);
    const full = refreshWallet(granted({ freeBalance: 100 }), free, monday, { weeklyTopUpEligible: true });
    expect(full.wallet.freeBalance).toBe(100);
    expect(full.grants).toEqual([]);
  });

  it("skips ineligible accounts without using up the week", () => {
    const monday = new Date("2026-10-05T08:00:00Z");
    const skipped = refreshWallet(granted(), free, monday, { weeklyTopUpEligible: false });
    expect(skipped.changed).toBe(false);
    expect(weeklyTopUpDue(skipped.wallet, free, monday)).toBe(true);
  });

  it("does not top up paid plans", () => {
    expect(weeklyTopUpDue(granted({ plan: "student" }), student, new Date("2026-10-05T08:00:00Z"))).toBe(false);
  });

  it("requires a verified email and activity in the last 30 days", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const old = new Date("2026-09-01T12:00:00Z");
    expect(weeklyTopUpEligible({ emailVerified: false, createdAt: now, lastSpendAt: now, now })).toBe(false);
    expect(weeklyTopUpEligible({ emailVerified: true, createdAt: old, lastSpendAt: null, now })).toBe(false);
    expect(weeklyTopUpEligible({ emailVerified: true, createdAt: old, lastSpendAt: new Date("2026-11-20T12:00:00Z"), now })).toBe(true);
    expect(weeklyTopUpEligible({ emailVerified: true, createdAt: new Date("2026-11-25T12:00:00Z"), lastSpendAt: null, now })).toBe(true);
  });
});

describe("evaluateAction", () => {
  it("allows an action covered by both the daily cap and the monthly pool", () => {
    expect(gate({ cost: 60, action: "lit-review" })).toEqual({ ok: true, cost: 60 });
  });

  it("checks both layers on paid plans", () => {
    expect(gate({ cost: 60, wallet: wallet({ dailyBalance: 59 }) })).toMatchObject({ ok: false, reason: "DAILY_LIMIT" });
    expect(gate({ cost: 60, wallet: wallet({ monthBalance: 59 }) })).toMatchObject({ ok: false, reason: "POOL_EMPTY" });
    // An empty pool is reported first: waiting for tomorrow would not help.
    expect(gate({ cost: 60, wallet: wallet({ dailyBalance: 0, monthBalance: 0 }) })).toMatchObject({ reason: "POOL_EMPTY" });
  });

  it("subtracts coins held by outputs still being drafted", () => {
    expect(gate({ cost: 45, wallet: wallet({ dailyBalance: 80 }), reserved: 60 })).toMatchObject({ reason: "DAILY_LIMIT" });
    expect(gate({ cost: 45, wallet: wallet({ dailyBalance: 80 }), reserved: 35 })).toMatchObject({ ok: true });
  });

  it("uses the free balance on Free", () => {
    const freeWallet = wallet({ plan: "free", dailyBalance: 0, monthBalance: 0, freeBalance: 30 });
    expect(gate({ plan: free, wallet: freeWallet, cost: 5 })).toMatchObject({ ok: true });
    expect(gate({ plan: free, wallet: freeWallet, cost: 35, action: "lit-review-short" })).toMatchObject({ reason: "OUT_OF_COINS" });
  });

  it("allows one free document, then locks both kinds", () => {
    const freeWallet = wallet({ plan: "free", freeBalance: 60 });
    const base = { plan: free, wallet: freeWallet };
    expect(gate({ ...base, action: "lit-review-short", cost: 35 })).toMatchObject({ ok: true });
    expect(gate({ ...base, action: "background", cost: 45 })).toMatchObject({ ok: true });

    const used = { ...verified, freeDocumentType: "lit-review" };
    expect(gate({ ...base, user: used, action: "background", cost: 45 })).toMatchObject({ reason: "DOC_LOCKED" });
    expect(gate({ ...base, user: used, action: "lit-review-short", cost: 35 })).toMatchObject({ reason: "DOC_LOCKED" });
    expect(gate({ ...base, inFlightDocument: true, action: "background", cost: 45 })).toMatchObject({ reason: "DOC_LOCKED" });
    // Summaries and questions still work with the remaining coins.
    expect(gate({ ...base, user: used, action: "summary-basic", cost: 2 })).toMatchObject({ ok: true });
    // Other undergraduate work is limited by coins only.
    expect(gate({ ...base, user: used, action: "it-report-preview", cost: 11 })).toMatchObject({ ok: true });
  });

  it("does not apply the free document rule to paid plans", () => {
    const used = { ...verified, freeDocumentType: "lit-review" };
    expect(gate({ user: used, action: "background", cost: 45 })).toMatchObject({ ok: true });
  });

  it("requires the document kind to be in the plan", () => {
    expect(gate({ plan: free, wallet: wallet({ freeBalance: 60 }), action: "it-report-preview", cost: 11 })).toMatchObject({ ok: true });
    expect(gate({ plan: free, wallet: wallet({ freeBalance: 60 }), action: "presentation", cost: 35 })).toMatchObject({
      reason: "NEED_UPGRADE",
    });
    expect(gate({ action: "it-report", cost: 35 })).toMatchObject({ ok: true });
  });

  it("gates export formats by plan", () => {
    expect(gate({ plan: free, action: "export-pdf", cost: 0 })).toMatchObject({ ok: true });
    expect(gate({ plan: free, action: "export-docx", cost: 0 })).toMatchObject({ reason: "EXPORT_LOCKED" });
    expect(gate({ action: "export-docx", cost: 0 })).toMatchObject({ ok: true });
    expect(gate({ action: "export-citations", cost: 0 })).toMatchObject({ reason: "EXPORT_LOCKED" });
    expect(gate({ plan: pro, wallet: wallet({ plan: "pro", dailyBalance: 250, monthBalance: 2000 }), action: "export-citations", cost: 0 })).toMatchObject({ ok: true });
  });

  it("treats a legacy row without formats as PDF only", () => {
    expect(exportFormatsOf({ canExport: true, exportFormats: [] })).toEqual(["pdf"]);
    expect(exportFormatsOf({ canExport: false, exportFormats: ["pdf"] })).toEqual([]);
  });

  it("blocks unverified email addresses and lapsed plans first", () => {
    expect(gate({ user: { ...verified, emailVerified: false } })).toMatchObject({ reason: "EMAIL_UNVERIFIED" });
    expect(gate({ user: { ...verified, planStatus: "lapsed" } })).toMatchObject({ reason: "NEED_UPGRADE" });
    expect(gate({ user: { ...verified, planStatus: "grace" } })).toMatchObject({ ok: true });
  });

  it("allows actions that cost nothing regardless of balance", () => {
    expect(gate({ cost: 0, wallet: wallet({ dailyBalance: -10, monthBalance: -10 }) })).toMatchObject({ ok: true });
  });
});

describe("applyCharge", () => {
  it("deducts from the daily cap and the monthly pool together", () => {
    const next = applyCharge(wallet({ dailyBalance: 80, monthBalance: 500 }), student, 60);
    expect(next).toMatchObject({ dailyBalance: 20, monthBalance: 440, spentToday: 60, spentMonth: 60, spentTotal: 60 });
  });

  it("allows a negative balance bounded by minus the action's cost", () => {
    expect(applyCharge(wallet({ dailyBalance: 20, monthBalance: 300 }), student, 60).dailyBalance).toBe(-40);
    expect(applyCharge(wallet({ dailyBalance: -10, monthBalance: 300 }), student, 60).dailyBalance).toBe(-60);
    // Already below the bound: the balance is not pushed further down.
    expect(applyCharge(wallet({ dailyBalance: -90, monthBalance: 300 }), student, 60).dailyBalance).toBe(-90);
  });

  it("charges the free balance on Free", () => {
    const next = applyCharge(wallet({ plan: "free", dailyBalance: 0, monthBalance: 0, freeBalance: 30 }), free, 35);
    expect(next).toMatchObject({ freeBalance: -5, dailyBalance: 0, monthBalance: 0, spentToday: 0, spentTotal: 35 });
  });
});

describe("limits", () => {
  it("enforces the topic limit (null = unlimited)", () => {
    expect(checkTopicLimit(free, 1)).toBeNull();
    expect(checkTopicLimit(free, 2)).toBe("LIMIT_REACHED");
    expect(checkTopicLimit(student, 4)).toBeNull();
    expect(checkTopicLimit(student, 5)).toBe("LIMIT_REACHED");
    expect(checkTopicLimit(pro, 10_000)).toBeNull();
  });

  it("checks uploads by type, size, quota and monthly count", () => {
    const ok = { kind: "pdf", bytes: 1024, storageBytesUsed: 0, monthlyCount: 0 };
    expect(checkUpload(free, ok)).toBeNull();
    expect(checkUpload(free, { ...ok, monthlyCount: 1 })).toBe("LIMIT_REACHED");
    expect(checkUpload(free, { ...ok, bytes: 6 * 1024 * 1024 })).toBe("FILE_TOO_LARGE");
    expect(checkUpload(free, { ...ok, kind: "image" })).toBe("TYPE_NOT_ALLOWED");
    expect(checkUpload(free, { ...ok, storageBytesUsed: 50 * 1024 * 1024 })).toBe("QUOTA_FULL");
    expect(checkUpload(student, ok)).toBeNull();
    expect(checkUpload(student, { ...ok, kind: "docx" })).toBeNull();
    expect(checkUpload(student, { ...ok, kind: "pptx" })).toBe("TYPE_NOT_ALLOWED");
    expect(checkUpload(pro, { ...ok, kind: "docx" })).toBeNull();
    expect(checkUpload(student, { ...ok, bytes: 26 * 1024 * 1024 })).toBe("FILE_TOO_LARGE");
    expect(checkUpload(student, { ...ok, storageBytesUsed: 500 * 1024 * 1024 })).toBe("QUOTA_FULL");
    expect(checkUpload(student, { ...ok, monthlyCount: 15 })).toBe("LIMIT_REACHED");
  });
});

describe("summary and meter", () => {
  it("summarises paid and free wallets", () => {
    const now = new Date("2026-10-03T10:00:00Z");
    const paid = summariseWallet(wallet({ dailyBalance: 44, monthBalance: 300, spentToday: 36 }), student, {
      emailVerified: true,
      transactions: [],
      now,
    });
    expect(paid.daily).toEqual({ remaining: 44, cap: 80, spent: 36 });
    expect(paid.month?.remaining).toBe(300);
    expect(paid.free).toBeNull();
    expect(paid.nextRefillAt).toBe("2026-10-03T23:00:00.000Z");

    const freeSummary = summariseWallet(wallet({ plan: "free", freeBalance: 45 }), free, { emailVerified: true, transactions: [], now });
    expect(freeSummary.free).toEqual({ remaining: 45, total: 100, spent: 0, weeklyTopUp: 15, nextTopUpAt: "2026-10-04T23:00:00.000Z" });
    expect(freeSummary.daily).toBeNull();
    expect(freeSummary.nextRefillAt).toBeNull();
  });

  it("colours the meter by the layer that runs out first", () => {
    const now = new Date();
    const summary = summariseWallet(wallet({ dailyBalance: 70, monthBalance: 90 }), student, { emailVerified: true, transactions: [], now });
    expect(remainingShare(summary)).toBeCloseTo(0.18);
    expect(meterTone(0.51)).toBe("good");
    expect(meterTone(0.5)).toBe("warn");
    expect(meterTone(0.2)).toBe("warn");
    expect(meterTone(0.19)).toBe("low");
  });
});
