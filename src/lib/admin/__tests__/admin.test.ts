import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
const upsert = vi.fn();
const updateMany = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    pricingConfig: { upsert: (...a: unknown[]) => upsert(...a) },
    actionCost: { upsert: (...a: unknown[]) => upsert(...a) },
    packageConfig: { updateMany: (...a: unknown[]) => updateMany(...a) },
  },
}));
vi.mock("@/lib/billing/config", () => ({ clearBillingConfigCache: vi.fn() }));

import { isAdminEmail } from "../access";
import { setActionCost, setPackage, setPricingRule } from "../service";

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
    upsert.mockReset();
    updateMany.mockReset();
  });

  it("accepts values shaped like the default and rejects others", async () => {
    expect(await setPricingRule("referralPct", 10, "a")).toEqual({ ok: true });
    expect(await setPricingRule("reminderThresholds", [60, 20], "a")).toEqual({ ok: true });
    expect(await setPricingRule("payoutMinimumKobo", null, "a")).toEqual({ ok: true });
    expect(await setPricingRule("vatOnUsd", true, "a")).toEqual({ ok: true });
    expect(await setPricingRule("referralPct", -1, "a")).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("referralPct", Number.NaN, "a")).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("vatOnUsd", 1, "a")).toEqual({ ok: false, error: "INVALID" });
    expect(await setPricingRule("nope", 1, "a")).toEqual({ ok: false, error: "UNKNOWN" });
    expect(upsert).toHaveBeenCalledTimes(4);
  });

  it("validates packages and action costs", async () => {
    updateMany.mockResolvedValue({ count: 1 });
    expect(await setPackage("project", { priceMinor: 1_500_000, coins: 9000, active: true }, "a")).toEqual({ ok: true });
    expect(await setPackage("project", { priceMinor: 1.5, coins: 9000, active: true }, "a")).toEqual({ ok: false, error: "INVALID" });
    updateMany.mockResolvedValue({ count: 0 });
    expect(await setPackage("missing", { priceMinor: 1, coins: 1, active: true }, "a")).toEqual({ ok: false, error: "UNKNOWN" });
    expect(await setActionCost("unknown-action", 5, "a")).toEqual({ ok: false, error: "UNKNOWN" });
  });
});
