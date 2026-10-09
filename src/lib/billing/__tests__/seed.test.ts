import { describe, expect, it, vi } from "vitest";
import { ACTION_COST_DEFAULTS, PACKAGE_DEFAULTS, PLAN_DEFAULTS, PRICING_DEFAULTS, SUPERSEDED_ACTION_COSTS } from "../defaults";
import { seedBillingDefaults } from "../seed";

type Row = { documentKinds: string[]; uploadKinds: string[]; freeWallet?: number | null };

function client(rows: Record<string, Row> = {}) {
  const current: Record<string, Row> = {
    free: { documentKinds: [...PLAN_DEFAULTS.free.documentKinds], uploadKinds: [...PLAN_DEFAULTS.free.uploadKinds], freeWallet: PLAN_DEFAULTS.free.freeWallet },
    paid: { documentKinds: [...PLAN_DEFAULTS.paid.documentKinds], uploadKinds: [...PLAN_DEFAULTS.paid.uploadKinds] },
    ...rows,
  };
  const table = () => ({ createMany: vi.fn(async () => ({ count: 0 })), upsert: vi.fn() });
  return {
    planConfig: {
      ...table(),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => current[where.id] ?? null),
      update: vi.fn(),
    },
    actionCost: { ...table(), updateMany: vi.fn(async () => ({ count: 1 })) },
    packageConfig: table(),
    pricingConfig: table(),
  };
}

describe("seedBillingDefaults", () => {
  it("moves action costs still on an earlier default to the new rate, and only those", async () => {
    const c = client();
    await seedBillingDefaults(c as never);
    expect(c.actionCost.updateMany).toHaveBeenCalledWith({ where: { action: "lit-review", coins: { in: [60] } }, data: { coins: ACTION_COST_DEFAULTS["lit-review"] } });
    expect(c.actionCost.updateMany).toHaveBeenCalledWith({ where: { action: "full-project", coins: { in: [180] } }, data: { coins: ACTION_COST_DEFAULTS["full-project"] } });
    expect(c.actionCost.updateMany).toHaveBeenCalledTimes(Object.keys(SUPERSEDED_ACTION_COSTS).length);
  });

  it("adds the presentation to an older Free row and moves the old free grant", async () => {
    const c = client({ free: { documentKinds: ["lit-review", "background", "it-report", "full-document"], uploadKinds: ["pdf"], freeWallet: 60 } });
    await seedBillingDefaults(c as never);
    expect(c.planConfig.update).toHaveBeenCalledWith({
      where: { id: "free" },
      data: { freeWallet: PLAN_DEFAULTS.free.freeWallet, documentKinds: ["lit-review", "background", "it-report", "full-document", "presentation"] },
    });
  });

  it("leaves an edited free grant alone", async () => {
    const c = client({ free: { documentKinds: [...PLAN_DEFAULTS.free.documentKinds], uploadKinds: ["pdf"], freeWallet: 300 } });
    await seedBillingDefaults(c as never);
    expect(c.planConfig.update).not.toHaveBeenCalled();
  });

  it("seeds packages, pricing rules and the full-document costs", async () => {
    const c = client();
    await seedBillingDefaults(c as never);
    expect(c.packageConfig.createMany).toHaveBeenCalledWith({ data: PACKAGE_DEFAULTS, skipDuplicates: true });
    const pricing = (c.pricingConfig.createMany.mock.calls[0] as unknown as [{ data: { key: string; value: unknown }[] }])[0].data;
    expect(pricing).toEqual(expect.arrayContaining([{ key: "bundleDiscountPct", value: PRICING_DEFAULTS.bundleDiscountPct }]));
    const costs = (c.actionCost.createMany.mock.calls[0] as unknown as [{ data: { action: string; coins: number }[] }])[0].data;
    expect(costs).toEqual(expect.arrayContaining([{ action: "full-project", coins: ACTION_COST_DEFAULTS["full-project"] }]));
  });

  it("restores every row with --reset and skips the upgrade pass", async () => {
    const c = client();
    await seedBillingDefaults(c as never, { overwrite: true });
    const coins = ACTION_COST_DEFAULTS["summary-basic"];
    expect(c.actionCost.upsert).toHaveBeenCalledWith({ where: { action: "summary-basic" }, create: { action: "summary-basic", coins }, update: { coins } });
    expect(c.packageConfig.upsert).toHaveBeenCalledTimes(PACKAGE_DEFAULTS.length);
    expect(c.actionCost.updateMany).not.toHaveBeenCalled();
  });
});
