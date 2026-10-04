import { describe, expect, it, vi } from "vitest";
import { ACTION_COST_DEFAULTS, PLAN_DEFAULTS, SUPERSEDED_ACTION_COSTS } from "../defaults";
import { seedBillingDefaults } from "../seed";

type Row = { documentKinds: string[]; uploadKinds: string[] };

function client(rows: Record<string, Row> = {}) {
  const current: Record<string, Row> = {
    free: { documentKinds: [...PLAN_DEFAULTS.free.documentKinds], uploadKinds: [...PLAN_DEFAULTS.free.uploadKinds] },
    student: { documentKinds: [...PLAN_DEFAULTS.student.documentKinds], uploadKinds: [...PLAN_DEFAULTS.student.uploadKinds] },
    pro: { documentKinds: [...PLAN_DEFAULTS.pro.documentKinds], uploadKinds: [...PLAN_DEFAULTS.pro.uploadKinds] },
    ...rows,
  };
  return {
    planConfig: {
      createMany: vi.fn(async () => ({ count: 0 })),
      upsert: vi.fn(),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => current[where.id] ?? null),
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
    expect(c.planConfig.update).not.toHaveBeenCalled();
  });

  it("appends document and upload kinds added since a plan row was seeded, keeping the rest", async () => {
    const c = client({
      student: { documentKinds: ["lit-review", "background", "it-report"], uploadKinds: ["pdf", "image"] },
      pro: { documentKinds: ["lit-review", "background", "it-report", "presentation"], uploadKinds: [...PLAN_DEFAULTS.pro.uploadKinds] },
    });
    await seedBillingDefaults(c as never);
    expect(c.planConfig.update).toHaveBeenCalledWith({
      where: { id: "student" },
      data: {
        documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document"],
        uploadKinds: ["pdf", "image", "docx"],
      },
    });
    expect(c.planConfig.update).toHaveBeenCalledWith({
      where: { id: "pro" },
      data: { documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document", "full-higher-degree"] },
    });
    expect(c.planConfig.update).toHaveBeenCalledTimes(2);
  });

  it("seeds the full-document costs", async () => {
    const c = client();
    await seedBillingDefaults(c as never);
    const data = (c.actionCost.createMany.mock.calls[0] as unknown as [{ data: { action: string; coins: number }[] }])[0].data;
    expect(data).toEqual(
      expect.arrayContaining([
        { action: "full-project", coins: 180 },
        { action: "full-proposal", coins: 90 },
        { action: "full-paper", coins: 70 },
        { action: "full-document", coins: 120 },
        { action: "full-dissertation", coins: 350 },
        { action: "full-thesis", coins: 500 },
      ]),
    );
  });

  it("restores every row with --reset and skips the upgrade pass", async () => {
    const c = client();
    await seedBillingDefaults(c as never, { overwrite: true });
    expect(c.actionCost.upsert).toHaveBeenCalledWith({ where: { action: "summary-basic" }, create: { action: "summary-basic", coins: 3 }, update: { coins: 3 } });
    expect(c.actionCost.updateMany).not.toHaveBeenCalled();
  });
});
