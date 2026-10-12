import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
const write = vi.fn();
const createChange = vi.fn();
const findPackage = vi.fn();
const tx = { configChange: { create: (...a: unknown[]) => createChange(...a) } };
vi.mock("@/lib/db", () => ({
  db: {
    pricingConfig: { findUnique: vi.fn().mockResolvedValue(null) },
    actionCost: { findUnique: vi.fn().mockResolvedValue(null) },
    packageConfig: { findUnique: (...a: unknown[]) => findPackage(...a) },
    featureFlag: { findUnique: vi.fn().mockResolvedValue(null) },
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  },
}));
vi.mock("@/lib/billing/config", () => ({ clearBillingConfigCache: vi.fn() }));
vi.mock("@/lib/billing/config-changes", () => ({ writeConfigValue: (...a: unknown[]) => write(...a) }));
vi.mock("@/lib/flags", () => ({ clearFlagCache: vi.fn(), FLAG_DEFAULTS: { groupPool: true }, FLAG_KEYS: ["groupPool"] }));
vi.mock("../audit", () => ({ recordAudit: vi.fn() }));

import { isAdminEmail } from "../access";
import { setActionCost, setFlag, setPackage, setPricingRule } from "../service";

const admin = { id: "a", email: "owner@example.com" };

describe("isAdminEmail", () => {
  const saved = process.env.ADMIN_EMAILS;
  beforeEach(() => {
    process.env.ADMIN_EMAILS = " Owner@Example.com , ops@example.com";
  });
  afterEach(() => {
    process.env.ADMIN_EMAILS = saved;
  });

  it("matches listed addresses regardless of case and spacing", () => {
    expect(isAdminEmail("owner@example.com")).toBe(true);
    expect(isAdminEmail("OPS@example.com ")).toBe(true);
    expect(isAdminEmail("someone@example.com")).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
  });

  it("nobody is an admin when the list is empty", () => {
    process.env.ADMIN_EMAILS = "";
    expect(isAdminEmail("owner@example.com")).toBe(false);
  });
});

describe("config edits", () => {
  beforeEach(() => {
    write.mockReset();
    createChange.mockReset();
    findPackage.mockReset();
  });

  it("accepts values shaped like the default and rejects others", async () => {
    const ok = { ok: true, scheduled: false };
    expect(await setPricingRule("referralPct", 10, admin)).toEqual(ok);
    expect(await setPricingRule("reminderThresholds", [60, 20], admin)).toEqual(ok);
    expect(await setPricingRule("payoutMinimumKobo", 1_000_000, admin)).toEqual(ok);
    expect(await setPricingRule("vatOnUsd", true, admin)).toEqual(ok);
    expect(await setPricingRule("referralPct", -1, admin)).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("payoutMinimumKobo", null, admin)).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("referralPct", Number.NaN, admin)).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("vatOnUsd", 1, admin)).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("nope", 1, admin)).toEqual({ ok: false, error: "UNKNOWN" });
    expect(write).toHaveBeenCalledTimes(4);
    expect(createChange).toHaveBeenCalledTimes(4);
  });

  it("validates packages and action costs", async () => {
    findPackage.mockResolvedValue({ priceMinor: 1, coins: 1, active: true });
    expect(await setPackage("project", { priceMinor: 1_500_000, coins: 9000, active: true }, admin)).toEqual({ ok: true, scheduled: false });
    expect(await setPackage("project", { priceMinor: 1.5, coins: 9000, active: true }, admin)).toEqual({ ok: false, error: "INVALID" });
    findPackage.mockResolvedValue(null);
    expect(await setPackage("missing", { priceMinor: 1, coins: 1, active: true }, admin)).toEqual({ ok: false, error: "UNKNOWN" });
    expect(await setActionCost("unknown-action", 5, admin)).toEqual({ ok: false, error: "UNKNOWN" });
  });

  it("schedules future changes without writing them, and refuses past dates", async () => {
    const future = new Date(Date.now() + 86_400_000);
    expect(await setActionCost("brief", 20, admin, { effectiveAt: future })).toEqual({ ok: true, scheduled: true });
    expect(write).not.toHaveBeenCalled();
    expect(createChange.mock.calls[0][0].data.status).toBe("scheduled");
    expect(await setActionCost("brief", 20, admin, { effectiveAt: new Date(Date.now() - 3_600_000) })).toEqual({ ok: false, error: "PAST" });
  });

  it("only switches known flags", async () => {
    expect(await setFlag("groupPool", false, admin)).toEqual({ ok: true, scheduled: false });
    expect(await setFlag("nope", false, admin)).toEqual({ ok: false, error: "UNKNOWN" });
  });
});
