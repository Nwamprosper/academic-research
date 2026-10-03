import { describe, expect, it, vi } from "vitest";
import { ACTION_COST_DEFAULTS, SUPERSEDED_ACTION_COSTS } from "../defaults";
import { seedBillingDefaults } from "../seed";

function client() {
  return {
    planConfig: {
      createMany: vi.fn(async () => ({ count: 0 })),
      upsert: vi.fn(),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        documentKinds: where.id === "free" ? ["lit-review", "background"] : ["lit-review", "background", "it-report", "presentation"],
      })),
      update: vi.fn(),
    },
    actionCost: { createMany: vi.fn(async () => ({ count: 0 })), upsert: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
  };
}

describe("seedBillingDefaults", () => {
  it("moves rows still on a superseded default to the current one, and only those", async () => {
    const c = client();
    const result = await seedBillingDefaults(c as never);
    expect(c.actionCost.updateMany).toHaveBeenCalledWith({
      where: { action: "summary-basic", coins: { in: [2] } },
      data: { coins: ACTION_COST_DEFAULTS["summary-basic"] },
    });
    expect(c.actionCost.updateMany).toHaveBeenCalledTimes(Object.keys(SUPERSEDED_ACTION_COSTS).length);
    expect(result.updated).toBe(1);
  });

  it("appends document kinds added since a plan row was seeded, keeping the rest", async () => {
    const c = client();
    c.planConfig.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      documentKinds: where.id === "free" ? ["lit-review", "background"] : ["lit-review", "background", "it-report"],
    }));
    await seedBillingDefaults(c as never);
    expect(c.planConfig.update).toHaveBeenCalledWith({
      where: { id: "student" },
      data: { documentKinds: ["lit-review", "background", "it-report", "presentation"] },
    });
    expect(c.planConfig.update).toHaveBeenCalledWith({
      where: { id: "pro" },
      data: { documentKinds: ["lit-review", "background", "it-report", "presentation"] },
    });
    expect(c.planConfig.update).toHaveBeenCalledTimes(2);
  });

  it("restores every row with --reset and skips the upgrade pass", async () => {
    const c = client();
    await seedBillingDefaults(c as never, { overwrite: true });
    expect(c.actionCost.upsert).toHaveBeenCalledWith({ where: { action: "summary-basic" }, create: { action: "summary-basic", coins: 3 }, update: { coins: 3 } });
    expect(c.actionCost.updateMany).not.toHaveBeenCalled();
  });
});
