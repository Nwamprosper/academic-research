import type { PrismaClient } from "@/generated/prisma/client";
import { ACTION_COST_DEFAULTS, ADDED_DOCUMENT_KINDS, PLAN_DEFAULTS, PLAN_IDS, SUPERSEDED_ACTION_COSTS, type ActionId, type PlanId } from "./defaults";

type BillingClient = Pick<PrismaClient, "planConfig" | "actionCost">;

function planRow(id: (typeof PLAN_IDS)[number]) {
  return { ...PLAN_DEFAULTS[id] };
}

/**
 * Writes default plan and cost rows. By default only missing rows are inserted, rows still holding a
 * superseded default move to the current one, and document kinds added since a plan row was seeded are
 * appended, so values edited in the database are kept; `overwrite` restores every row to the defaults.
 */
export async function seedBillingDefaults(client: BillingClient, options: { overwrite?: boolean } = {}) {
  if (options.overwrite) {
    for (const id of PLAN_IDS) {
      const row = planRow(id);
      await client.planConfig.upsert({ where: { id }, create: row, update: row });
    }
    for (const [action, coins] of Object.entries(ACTION_COST_DEFAULTS)) {
      await client.actionCost.upsert({ where: { action }, create: { action, coins }, update: { coins } });
    }
    return { plans: PLAN_IDS.length, actions: Object.keys(ACTION_COST_DEFAULTS).length, updated: 0 };
  }
  const plans = await client.planConfig.createMany({ data: PLAN_IDS.map(planRow), skipDuplicates: true });
  const actions = await client.actionCost.createMany({
    data: (Object.keys(ACTION_COST_DEFAULTS) as ActionId[]).map((action) => ({ action, coins: ACTION_COST_DEFAULTS[action] })),
    skipDuplicates: true,
  });
  let updated = 0;
  for (const [action, old] of Object.entries(SUPERSEDED_ACTION_COSTS) as [ActionId, number[]][]) {
    const result = await client.actionCost.updateMany({
      where: { action, coins: { in: old } },
      data: { coins: ACTION_COST_DEFAULTS[action] },
    });
    updated += result.count;
  }
  for (const [id, kinds] of Object.entries(ADDED_DOCUMENT_KINDS) as [PlanId, string[]][]) {
    const row = await client.planConfig.findUnique({ where: { id }, select: { documentKinds: true } });
    const missing = row ? kinds.filter((k) => !row.documentKinds.includes(k)) : [];
    if (!row || !missing.length) continue;
    await client.planConfig.update({ where: { id }, data: { documentKinds: [...row.documentKinds, ...missing] } });
    updated++;
  }
  return { plans: plans.count, actions: actions.count, updated };
}
