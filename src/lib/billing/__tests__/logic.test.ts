import { describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "../defaults";
import {
  addCoins,
  addMonths,
  applyCharge,
  checkUpload,
  endMonth,
  evaluateAction,
  exportFormatsOf,
  refreshWallet,
  reminderDue,
  resetDayKey,
  resetMonth,
  summariseWallet,
  totalCoins,
  type GateInput,
  type PlanLimits,
  type WalletState,
} from "../logic";
import { meterTone, remainingShare } from "../types";

const free = PLAN_DEFAULTS.free as PlanLimits;
const paid = PLAN_DEFAULTS.paid as PlanLimits;

function wallet(overrides: Partial<WalletState> = {}): WalletState {
  return {
    balance: 3500,
    monthBalance: 0,
    monthlyPool: 0,
    monthResetAt: null,
    spentMonth: 0,
    spentTotal: 0,
    freeGranted: true,
    cycleCoins: 3500,
    reminderLevel: null,
    ...overrides,
  };
}

const verified = { emailVerified: true, planStatus: "active", freeDocumentType: null };

function gate(overrides: Partial<GateInput>): ReturnType<typeof evaluateAction> {
  return evaluateAction({ action: "qa", cost: 40, plan: paid, wallet: wallet(), user: verified, ...overrides });
}

describe("calendar helpers", () => {
  it("uses the Lagos calendar day (UTC+1)", () => {
    expect(resetDayKey(new Date("2026-10-03T22:59:00Z"))).toBe("2026-10-03");
    expect(resetDayKey(new Date("2026-10-03T23:00:00Z"))).toBe("2026-10-04");
  });

  it("adds months and clamps to shorter months", () => {
    expect(addMonths(new Date("2026-01-31T12:00:00Z"), 1).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(addMonths(new Date("2026-10-03T12:00:00Z"), 1).toISOString()).toBe("2026-11-03T12:00:00.000Z");
  });
});

describe("wallet changes", () => {
  it("grants the free coins exactly once and starts a cycle", () => {
    const fresh = wallet({ balance: 0, freeGranted: false, cycleCoins: 0 });
    const first = refreshWallet(fresh, 150);
    expect(first.wallet).toMatchObject({ balance: 150, freeGranted: true, cycleCoins: 150, reminderLevel: null });
    expect(first.grants).toEqual([{ action: "grant", reason: "grant", coins: 150, note: "free" }]);
    const second = refreshWallet({ ...first.wallet, balance: 20 }, 150);
    expect(second.changed).toBe(false);
    expect(second.wallet.balance).toBe(20);
  });

  it("adds purchased coins and resets the reminder cycle", () => {
    const next = addCoins(wallet({ balance: 400, cycleCoins: 3500, reminderLevel: 30 }), 1000);
    expect(next).toMatchObject({ balance: 1400, cycleCoins: 1400, reminderLevel: null });
    const refund = addCoins(wallet({ balance: 400, reminderLevel: 30 }), 50, { newCycle: false });
    expect(refund).toMatchObject({ balance: 450, reminderLevel: 30 });
  });

  it("refills the monthly pool without roll-over and ends it with the plan", () => {
    const resetAt = new Date("2026-11-06T00:00:00Z");
    const next = resetMonth(wallet({ balance: 200, monthBalance: 900, spentMonth: 4100 }), 5000, resetAt);
    expect(next).toMatchObject({ monthBalance: 5000, monthlyPool: 5000, spentMonth: 0, cycleCoins: 5200 });
    expect(totalCoins(next)).toBe(5200);
    expect(endMonth(next)).toMatchObject({ monthBalance: 0, monthlyPool: 0, balance: 200, monthResetAt: null });
  });
});

describe("evaluateAction", () => {
  it("allows a paid action covered by the balance", () => {
    expect(gate({ action: "lit-review", cost: 480 })).toEqual({ ok: true, cost: 480 });
  });

  it("stops writing at 0 coins but not free actions", () => {
    expect(gate({ cost: 40, wallet: wallet({ balance: 0 }) })).toMatchObject({ ok: false, reason: "OUT_OF_COINS" });
    expect(gate({ action: "search", cost: 0, wallet: wallet({ balance: 0 }) })).toMatchObject({ ok: true });
    expect(gate({ action: "export-pdf", cost: 0, wallet: wallet({ balance: -10 }) })).toMatchObject({ ok: true });
  });

  it("counts the monthly pool and the balance together", () => {
    expect(gate({ cost: 500, wallet: wallet({ balance: 100, monthBalance: 400 }) })).toMatchObject({ ok: true });
    expect(gate({ cost: 501, wallet: wallet({ balance: 100, monthBalance: 400 }) })).toMatchObject({ reason: "OUT_OF_COINS" });
  });

  it("subtracts coins held by work still being written", () => {
    expect(gate({ cost: 480, wallet: wallet({ balance: 600 }), reserved: 200 })).toMatchObject({ reason: "OUT_OF_COINS" });
    expect(gate({ cost: 480, wallet: wallet({ balance: 600 }), reserved: 100 })).toMatchObject({ ok: true });
  });

  it("runs one writing job at a time", () => {
    expect(gate({ busy: true })).toMatchObject({ ok: false, reason: "BUSY" });
    expect(gate({ busy: true, action: "search", cost: 0 })).toMatchObject({ ok: true });
  });

  it("keeps the finish-line reserve for the main deliverable", () => {
    expect(gate({ cost: 400, wallet: wallet({ balance: 2000 }), reserve: 1800 })).toMatchObject({ reason: "RESERVE" });
    expect(gate({ cost: 200, wallet: wallet({ balance: 2000 }), reserve: 1800 })).toMatchObject({ ok: true });
  });

  it("allows one free document, then locks both kinds", () => {
    const base = { plan: free, wallet: wallet({ balance: 150 }) };
    expect(gate({ ...base, action: "lit-review-short", cost: 100 })).toMatchObject({ ok: true });
    const used = { ...verified, freeDocumentType: "lit-review" };
    expect(gate({ ...base, user: used, action: "background", cost: 100 })).toMatchObject({ reason: "DOC_LOCKED" });
    expect(gate({ ...base, inFlightDocument: true, action: "background", cost: 100 })).toMatchObject({ reason: "DOC_LOCKED" });
    expect(gate({ ...base, user: used, action: "summary-basic", cost: 25 })).toMatchObject({ ok: true });
  });

  it("does not apply the free document rule to paid accounts", () => {
    expect(gate({ user: { ...verified, freeDocumentType: "lit-review" }, action: "background", cost: 360 })).toMatchObject({ ok: true });
  });

  it("gives the paid tier every work type and Free the preview kinds", () => {
    expect(gate({ plan: free, wallet: wallet({ balance: 150 }), action: "presentation", cost: 100 })).toMatchObject({ ok: true });
    expect(gate({ plan: free, wallet: wallet({ balance: 9000 }), action: "full-thesis", cost: 9000 })).toMatchObject({ reason: "NEED_UPGRADE" });
    expect(gate({ action: "full-thesis", cost: 3000 })).toMatchObject({ ok: true });
  });

  it("gates export formats by tier", () => {
    expect(gate({ plan: free, action: "export-pdf", cost: 0 })).toMatchObject({ ok: true });
    expect(gate({ plan: free, action: "export-docx", cost: 0 })).toMatchObject({ reason: "EXPORT_LOCKED" });
    expect(gate({ action: "export-docx", cost: 0 })).toMatchObject({ ok: true });
    expect(gate({ action: "export-citations", cost: 0 })).toMatchObject({ ok: true });
  });

  it("treats a legacy row without formats as PDF only", () => {
    expect(exportFormatsOf({ canExport: true, exportFormats: [] })).toEqual(["pdf"]);
    expect(exportFormatsOf({ canExport: false, exportFormats: ["pdf"] })).toEqual([]);
  });

  it("blocks unverified email addresses and lapsed free accounts first", () => {
    expect(gate({ user: { ...verified, emailVerified: false } })).toMatchObject({ reason: "EMAIL_UNVERIFIED" });
    expect(gate({ plan: free, wallet: wallet({ balance: 150 }), user: { ...verified, planStatus: "lapsed" } })).toMatchObject({ reason: "NEED_UPGRADE" });
    expect(gate({ user: { ...verified, planStatus: "grace" } })).toMatchObject({ ok: true });
  });
});

describe("applyCharge", () => {
  it("spends the monthly pool first, then the balance", () => {
    const next = applyCharge(wallet({ balance: 1000, monthBalance: 300 }), 500);
    expect(next).toMatchObject({ monthBalance: 0, balance: 800, spentMonth: 300, spentTotal: 500 });
  });

  it("allows a negative balance bounded by minus the cost", () => {
    expect(applyCharge(wallet({ balance: 20 }), 60).balance).toBe(-40);
    expect(applyCharge(wallet({ balance: -10 }), 60).balance).toBe(-60);
    expect(applyCharge(wallet({ balance: -90 }), 60).balance).toBe(-90);
  });
});

describe("low-coin reminders", () => {
  const thresholds = [50, 30];

  it("fires at 50% and then 30%, once each per cycle", () => {
    expect(reminderDue(wallet({ balance: 1800, cycleCoins: 3500 }), thresholds)).toBeNull();
    expect(reminderDue(wallet({ balance: 1750, cycleCoins: 3500 }), thresholds)).toBe(50);
    expect(reminderDue(wallet({ balance: 1500, cycleCoins: 3500, reminderLevel: 50 }), thresholds)).toBeNull();
    expect(reminderDue(wallet({ balance: 1000, cycleCoins: 3500, reminderLevel: 50 }), thresholds)).toBe(30);
    expect(reminderDue(wallet({ balance: 900, cycleCoins: 3500, reminderLevel: 30 }), thresholds)).toBeNull();
  });

  it("jumps straight to 30% and stays quiet at 0", () => {
    expect(reminderDue(wallet({ balance: 500, cycleCoins: 3500 }), thresholds)).toBe(30);
    expect(reminderDue(wallet({ balance: 0, cycleCoins: 3500 }), thresholds)).toBeNull();
  });
});

describe("uploads", () => {
  it("checks type, size, quota and monthly count", () => {
    const ok = { kind: "pdf", bytes: 1024, storageBytesUsed: 0, monthlyCount: 0 };
    expect(checkUpload(free, ok)).toBeNull();
    expect(checkUpload(free, { ...ok, monthlyCount: 1 })).toBe("LIMIT_REACHED");
    expect(checkUpload(free, { ...ok, bytes: 6 * 1024 * 1024 })).toBe("FILE_TOO_LARGE");
    expect(checkUpload(free, { ...ok, kind: "image" })).toBe("TYPE_NOT_ALLOWED");
    expect(checkUpload(free, { ...ok, storageBytesUsed: 50 * 1024 * 1024 })).toBe("QUOTA_FULL");
    expect(checkUpload(paid, { ...ok, kind: "docx" })).toBeNull();
    expect(checkUpload(paid, { ...ok, kind: "pptx" })).toBeNull();
    expect(checkUpload(paid, { ...ok, bytes: 51 * 1024 * 1024 })).toBe("FILE_TOO_LARGE");
    expect(checkUpload(paid, { ...ok, monthlyCount: 60 })).toBe("LIMIT_REACHED");
  });
});

describe("summary and meter", () => {
  it("summarises the wallet for the coin bag", () => {
    const summary = summariseWallet(wallet({ balance: 1200, monthBalance: 800, monthlyPool: 5000, cycleCoins: 6000 }), paid, {
      emailVerified: true,
      transactions: [],
      thresholds: [50, 30],
      canTopUp: true,
    });
    expect(summary).toMatchObject({ paid: true, total: 2000, cycle: 6000, balance: 1200, canTopUp: true, reminder: 50 });
    expect(summary.month).toMatchObject({ remaining: 800, pool: 5000 });
    expect(remainingShare(summary)).toBeCloseTo(1 / 3);
  });

  it("colours the meter by the share left", () => {
    expect(meterTone(0.51)).toBe("good");
    expect(meterTone(0.5)).toBe("warn");
    expect(meterTone(0.3)).toBe("warn");
    expect(meterTone(0.29)).toBe("low");
  });
});
