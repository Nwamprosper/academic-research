import "server-only";
import type { PlanConfig } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ACTION_COST_DEFAULTS, PLAN_DEFAULTS, PLAN_IDS, type ActionId, type PlanId } from "./defaults";
import type { PlanLimits } from "./logic";
import { seedBillingDefaults } from "./seed";

const CACHE_MS = 60_000;

type Snapshot = { plans: Map<string, PlanLimits>; costs: Map<string, number>; loadedAt: number };

let snapshot: Snapshot | null = null;
let loading: Promise<Snapshot> | null = null;

function toLimits(row: PlanConfig): PlanLimits {
  return {
    id: row.id,
    priceKobo: row.priceKobo,
    semesterPriceKobo: row.semesterPriceKobo,
    dailyCap: row.dailyCap,
    monthlyPool: row.monthlyPool,
    freeWallet: row.freeWallet,
    weeklyTopUp: row.weeklyTopUp,
    freeBalanceCap: row.freeBalanceCap,
    topicLimit: row.topicLimit,
    documentKinds: row.documentKinds,
    documentPreview: row.documentPreview,
    uploadKinds: row.uploadKinds,
    pdfPerMonth: row.pdfPerMonth,
    imagesPerMonth: row.imagesPerMonth,
    filesPerMonth: row.filesPerMonth,
    maxFileBytes: row.maxFileBytes,
    maxImageBytes: row.maxImageBytes,
    maxPdfPages: row.maxPdfPages,
    storageQuotaBytes: row.storageQuotaBytes,
    canExport: row.canExport,
    exportFormats: row.exportFormats ?? [],
    exportWatermark: row.exportWatermark,
    versionHistory: row.versionHistory,
    freeDocumentShort: row.freeDocumentShort,
  };
}

function defaultsSnapshot(): Snapshot {
  return {
    plans: new Map(PLAN_IDS.map((id) => [id, { ...PLAN_DEFAULTS[id] } as PlanLimits])),
    costs: new Map(Object.entries(ACTION_COST_DEFAULTS)),
    loadedAt: Date.now(),
  };
}

async function load(): Promise<Snapshot> {
  try {
    let [plans, costs] = await Promise.all([db.planConfig.findMany(), db.actionCost.findMany()]);
    if (plans.length < PLAN_IDS.length || costs.length < Object.keys(ACTION_COST_DEFAULTS).length) {
      await seedBillingDefaults(db);
      [plans, costs] = await Promise.all([db.planConfig.findMany(), db.actionCost.findMany()]);
    }
    const result = defaultsSnapshot();
    for (const row of plans) result.plans.set(row.id, toLimits(row));
    for (const row of costs) result.costs.set(row.action, row.coins);
    return result;
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.config_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return defaultsSnapshot();
  }
}

/** Plan and cost rows, cached briefly in-process; missing rows are seeded from the defaults. */
async function current(): Promise<Snapshot> {
  if (snapshot && Date.now() - snapshot.loadedAt < CACHE_MS) return snapshot;
  loading ??= load().finally(() => {
    loading = null;
  });
  snapshot = await loading;
  return snapshot;
}

/** All action costs (configured values over the defaults), e.g. for the plans page coin explainer. */
export async function getActionCosts(): Promise<Record<ActionId, number>> {
  const { costs } = await current();
  return Object.fromEntries(
    (Object.keys(ACTION_COST_DEFAULTS) as ActionId[]).map((action) => [action, costs.get(action) ?? ACTION_COST_DEFAULTS[action]]),
  ) as Record<ActionId, number>;
}

/** Unknown plan names fall back to Free. */
export async function getPlanConfig(plan: string): Promise<PlanLimits> {
  const { plans } = await current();
  return plans.get(plan) ?? plans.get("free") ?? ({ ...PLAN_DEFAULTS.free } as PlanLimits);
}

export async function getAllPlans(): Promise<PlanLimits[]> {
  const { plans } = await current();
  return PLAN_IDS.map((id) => plans.get(id) ?? ({ ...PLAN_DEFAULTS[id] } as PlanLimits));
}

export async function getActionCost(action: ActionId): Promise<number> {
  const { costs } = await current();
  return costs.get(action) ?? ACTION_COST_DEFAULTS[action] ?? 0;
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

/** Drops the in-process cache (after editing rows or in tests). */
export function clearBillingConfigCache() {
  snapshot = null;
}
