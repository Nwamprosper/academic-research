import "server-only";
import type { PackageConfig, PlanConfig } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import {
  ACTION_COST_DEFAULTS,
  PACKAGE_DEFAULTS,
  PLAN_DEFAULTS,
  PLAN_IDS,
  PRICING_DEFAULTS,
  type ActionId,
  type Currency,
  type PackageDefaults,
  type PackageKind,
  type PlanId,
  type PricingRules,
} from "./defaults";
import { applyDueConfigChanges } from "./config-changes";
import type { PlanLimits } from "./logic";
import { seedBillingDefaults } from "./seed";

const CACHE_MS = 60_000;

export type PackageInfo = PackageDefaults & { processorPlanId: string | null; active: boolean };

type Snapshot = {
  plans: Map<string, PlanLimits>;
  costs: Map<string, number>;
  packages: Map<string, PackageInfo>;
  pricing: PricingRules;
  loadedAt: number;
};

let snapshot: Snapshot | null = null;
let loading: Promise<Snapshot> | null = null;

function toLimits(row: PlanConfig): PlanLimits {
  return {
    id: row.id,
    freeWallet: row.freeWallet,
    slideCap: row.slideCap,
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

function toPackage(row: PackageConfig): PackageInfo {
  return {
    id: row.id,
    kind: row.kind as PackageKind,
    currency: row.currency as Currency,
    priceMinor: row.priceMinor,
    coins: row.coins,
    mainActions: row.mainActions as ActionId[],
    sort: row.sort,
    processorPlanId: row.processorPlanId,
    active: row.active,
  };
}

function defaultsSnapshot(): Snapshot {
  return {
    plans: new Map(PLAN_IDS.map((id) => [id, { ...PLAN_DEFAULTS[id] } as PlanLimits])),
    costs: new Map(Object.entries(ACTION_COST_DEFAULTS)),
    packages: new Map(PACKAGE_DEFAULTS.map((p) => [p.id, { ...p, processorPlanId: null, active: true }])),
    pricing: { ...PRICING_DEFAULTS },
    loadedAt: Date.now(),
  };
}

async function load(): Promise<Snapshot> {
  try {
    await applyDueConfigChanges().catch((error) => console.error(JSON.stringify({ event: "billing.config_changes_failed", error: error instanceof Error ? error.name : "UnknownError" })));
    const read = () => Promise.all([db.planConfig.findMany(), db.actionCost.findMany(), db.packageConfig.findMany(), db.pricingConfig.findMany()]);
    let [plans, costs, packages, pricing] = await read();
    if (
      plans.length < PLAN_IDS.length ||
      costs.length < Object.keys(ACTION_COST_DEFAULTS).length ||
      packages.length < PACKAGE_DEFAULTS.length ||
      pricing.length < Object.keys(PRICING_DEFAULTS).length
    ) {
      await seedBillingDefaults(db);
      [plans, costs, packages, pricing] = await read();
    }
    const result = defaultsSnapshot();
    for (const row of plans) result.plans.set(row.id, toLimits(row));
    for (const row of costs) result.costs.set(row.action, row.coins);
    for (const row of packages) result.packages.set(row.id, toPackage(row));
    for (const row of pricing) {
      if (row.key in PRICING_DEFAULTS) (result.pricing as Record<string, unknown>)[row.key] = row.value;
    }
    return result;
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.config_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return defaultsSnapshot();
  }
}

/** Tier, package, pricing and cost rows, cached briefly in-process; missing rows are seeded from the defaults. */
async function current(): Promise<Snapshot> {
  if (snapshot && Date.now() - snapshot.loadedAt < CACHE_MS) return snapshot;
  loading ??= load().finally(() => {
    loading = null;
  });
  snapshot = await loading;
  return snapshot;
}

/** All action costs (configured values over the defaults), e.g. for the pricing page coin explainer. */
export async function getActionCosts(): Promise<Record<ActionId, number>> {
  const { costs } = await current();
  return Object.fromEntries(
    (Object.keys(ACTION_COST_DEFAULTS) as ActionId[]).map((action) => [action, costs.get(action) ?? ACTION_COST_DEFAULTS[action]]),
  ) as Record<ActionId, number>;
}

/** Unknown tier names fall back to Free. */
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

/** Everything for sale, in display order (inactive rows included only with `all`). */
export async function getPackages(options: { kind?: PackageKind; currency?: Currency; all?: boolean } = {}): Promise<PackageInfo[]> {
  const { packages } = await current();
  return [...packages.values()]
    .filter((p) => (options.all || p.active) && (!options.kind || p.kind === options.kind) && (!options.currency || p.currency === options.currency))
    .sort((a, b) => a.sort - b.sort);
}

export async function getPackage(id: string): Promise<PackageInfo | null> {
  const { packages } = await current();
  return packages.get(id) ?? null;
}

export async function getPricing(): Promise<PricingRules> {
  return (await current()).pricing;
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

/** Drops the in-process cache (after editing rows or in tests). */
export function clearBillingConfigCache() {
  snapshot = null;
}
