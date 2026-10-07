import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  ACTION_COST_DEFAULTS,
  ADDED_DOCUMENT_KINDS,
  ADDED_UPLOAD_KINDS,
  PACKAGE_DEFAULTS,
  PLAN_DEFAULTS,
  PLAN_IDS,
  PRICING_DEFAULTS,
  SUPERSEDED_ACTION_COSTS,
  SUPERSEDED_PLAN_VALUES,
  type ActionId,
  type PlanDefaults,
  type PlanId,
} from "./defaults";

type BillingClient = Pick<PrismaClient, "planConfig" | "actionCost" | "packageConfig" | "pricingConfig">;

function planRow(id: (typeof PLAN_IDS)[number]) {
  return { ...PLAN_DEFAULTS[id] };
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
  }
  if (typeof a === "bigint" || typeof b === "bigint") return a != null && b != null && BigInt(a as bigint) === BigInt(b as bigint);
  return a === b;
}

/**
 * Fields of a stored plan row that still hold a superseded default (or the column default a migration
 * added), mapped to the current default. Missing fields (undefined) are never touched.
 */
export function supersededPlanUpdates(id: PlanId, row: Partial<Record<keyof PlanDefaults, unknown>>): Partial<PlanDefaults> {
  const superseded = SUPERSEDED_PLAN_VALUES[id] ?? {};
  const out: Record<string, unknown> = {};
  for (const [field, olds] of Object.entries(superseded) as [keyof PlanDefaults, unknown[]][]) {
    if (!(field in row) || row[field] === undefined) continue;
    const current = PLAN_DEFAULTS[id][field];
    if (sameValue(row[field], current)) continue;
    if (olds.some((old) => sameValue(row[field], old))) out[field] = current;
  }
  return out as Partial<PlanDefaults>;
}

const pricingRows = () => Object.entries(PRICING_DEFAULTS).map(([key, value]) => ({ key, value: (value === null ? Prisma.JsonNull : value) as never }));

/**
 * Writes default tier, package, pricing and cost rows. By default only missing rows are inserted, rows still
 * holding a superseded default move to the current one, and document and upload kinds added since a tier row
 * was seeded are appended, so values edited in the database are kept; `overwrite` restores every row.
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
    for (const row of PACKAGE_DEFAULTS) {
      await client.packageConfig.upsert({ where: { id: row.id }, create: row, update: row });
    }
    for (const row of pricingRows()) {
      await client.pricingConfig.upsert({ where: { key: row.key }, create: row, update: { value: row.value } });
    }
    return { plans: PLAN_IDS.length, actions: Object.keys(ACTION_COST_DEFAULTS).length, packages: PACKAGE_DEFAULTS.length, updated: 0 };
  }
  const plans = await client.planConfig.createMany({ data: PLAN_IDS.map(planRow), skipDuplicates: true });
  const actions = await client.actionCost.createMany({
    data: (Object.keys(ACTION_COST_DEFAULTS) as ActionId[]).map((action) => ({ action, coins: ACTION_COST_DEFAULTS[action] })),
    skipDuplicates: true,
  });
  const packages = await client.packageConfig.createMany({ data: PACKAGE_DEFAULTS, skipDuplicates: true });
  await client.pricingConfig.createMany({ data: pricingRows(), skipDuplicates: true });
  let updated = 0;
  for (const [action, old] of Object.entries(SUPERSEDED_ACTION_COSTS) as [ActionId, number[]][]) {
    const result = await client.actionCost.updateMany({
      where: { action, coins: { in: old } },
      data: { coins: ACTION_COST_DEFAULTS[action] },
    });
    updated += result.count;
  }
  for (const id of PLAN_IDS) {
    const documentKinds: string[] = ADDED_DOCUMENT_KINDS[id as PlanId] ?? [];
    const uploadKinds = ADDED_UPLOAD_KINDS[id as PlanId] ?? [];
    const hasSuperseded = Object.keys(SUPERSEDED_PLAN_VALUES[id as PlanId] ?? {}).length > 0;
    if (!documentKinds.length && !uploadKinds.length && !hasSuperseded) continue;
    const row = (await client.planConfig.findUnique({ where: { id } })) as (Partial<Record<keyof PlanDefaults, unknown>> & { documentKinds: string[]; uploadKinds: string[] }) | null;
    if (!row) continue;
    const missingDocs = documentKinds.filter((k) => !row.documentKinds.includes(k));
    const missingUploads = uploadKinds.filter((k) => !(row.uploadKinds ?? []).includes(k));
    const values = supersededPlanUpdates(id as PlanId, row);
    if (!missingDocs.length && !missingUploads.length && !Object.keys(values).length) continue;
    await client.planConfig.update({
      where: { id },
      data: {
        ...values,
        ...(missingDocs.length ? { documentKinds: [...row.documentKinds, ...missingDocs] } : {}),
        ...(missingUploads.length ? { uploadKinds: [...row.uploadKinds, ...missingUploads] } : {}),
      },
    });
    updated++;
  }
  return { plans: plans.count, actions: actions.count, packages: packages.count, updated };
}
