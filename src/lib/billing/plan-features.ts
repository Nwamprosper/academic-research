import { PLANS_COPY, planName } from "@/lib/copy/plans";
import { formatBytes, formatNaira } from "./format";
import { isPaidPlan, type PlanLimits } from "./logic";

/** Feature lines for a plan card (plans page and upgrade screen), all from config. */
export function planFeatures(plan: PlanLimits): string[] {
  const f = PLANS_COPY.features;
  const docs = plan.documentKinds.map((k) => PLANS_COPY.documentLabels[k] ?? k);
  const uploads = plan.uploadKinds.map((k) => PLANS_COPY.uploadLabels[k] ?? k);
  return [
    isPaidPlan(plan) ? f.dailyMonthly(plan.dailyCap!, plan.monthlyPool!) : f.freeCoins(plan.freeWallet ?? 0),
    f.topics(plan.topicLimit),
    plan.freeDocumentShort ? f.documentsFree : f.documents(docs),
    uploads.length ? f.uploads(uploads) : f.uploadsNone,
    ...(plan.storageQuotaBytes > BigInt(0) ? [f.storage(formatBytes(plan.storageQuotaBytes))] : []),
    plan.canExport ? f.exportYes : f.exportNo,
  ];
}

/** Serialisable plan card for client components (no bigint). */
export type UpgradePlanCard = { id: string; name: string; tagline: string; price: string; features: string[] };

export function toUpgradePlanCard(plan: PlanLimits): UpgradePlanCard {
  return {
    id: plan.id,
    name: planName(plan.id),
    tagline: PLANS_COPY.taglines[plan.id] ?? "",
    price: plan.priceKobo > 0 ? formatNaira(plan.priceKobo) : PLANS_COPY.free,
    features: planFeatures(plan),
  };
}

/** The paid plans shown side by side on the upgrade screen. */
export function upgradePlanCards(plans: PlanLimits[]): UpgradePlanCard[] {
  return plans.filter((p) => isPaidPlan(p) && p.priceKobo > 0).map(toUpgradePlanCard);
}
