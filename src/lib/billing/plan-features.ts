import { BILLING_COPY, packageName } from "@/lib/copy/billing";
import { PLANS_COPY } from "@/lib/copy/plans";
import type { PackageInfo } from "./config";
import { VERSION_LIMIT } from "./defaults";
import { formatBytes, formatMoney } from "./format";
import { isPaidPlan, type PlanLimits } from "./logic";

export type PlanRowKey = keyof typeof PLANS_COPY.rows;
export type PlanItem = { text: string; included: boolean };
export type PlanRow = { key: PlanRowKey; label: string; items: PlanItem[] };

/** Row order on every tier card. */
export const PLAN_ROW_KEYS: PlanRowKey[] = ["coins", "documents", "uploads", "storage", "export", "extras"];

const f = PLANS_COPY.features;
const yes = (text: string): PlanItem => ({ text, included: true });
const item = (text: string, included: boolean): PlanItem => ({ text, included });

/** "PDF, images and DOCX" */
export function listText(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const uploadLabel = (k: string) => PLANS_COPY.uploadLabels[k] ?? k;
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The rows of a tier card, all from config: what the tier includes and, greyed with a lock, what it does
 * not. `all` (every tier) supplies the upload types the paid tier adds.
 */
export function planRows(plan: PlanLimits, all: PlanLimits[] = [plan]): PlanRow[] {
  const has = (kind: string) => plan.documentKinds.includes(kind);
  const preview = plan.documentPreview;
  const allUploads = [...new Set(all.flatMap((p) => p.uploadKinds))];
  const missingUploads = allUploads.filter((k) => !plan.uploadKinds.includes(k));
  const kinds = plan.uploadKinds.map(uploadLabel);
  const size = formatBytes(plan.maxFileBytes);

  const coins: PlanItem[] = isPaidPlan(plan) ? [yes(f.paidCoins)] : [yes(f.freeJoin(plan.freeWallet ?? 0))];

  const documents: PlanItem[] = [
    item(plan.freeDocumentShort ? f.shortDocument : f.reviews, has("lit-review") || has("background")),
    item(preview ? f.itReportPreview : f.itReport, has("it-report")),
    item(preview ? f.fullDocumentPreview : f.fullDocument, has("full-document")),
    item(plan.slideCap ? f.presentationCapped(plan.slideCap) : f.presentation, has("presentation")),
    item(f.higherDegree, has("full-higher-degree")),
  ];

  const uploads: PlanItem[] = !kinds.length
    ? [item(f.uploadsNone, false)]
    : [
        yes(
          !isPaidPlan(plan) && plan.uploadKinds.length === 1 && plan.uploadKinds[0] === "pdf"
            ? f.uploadsMonthly(plan.pdfPerMonth, kinds[0], size)
            : f.uploads(capitalise(listText(kinds)), size),
        ),
        ...(missingUploads.length ? [item(f.uploadsLocked(capitalise(listText(missingUploads.map(uploadLabel)))), false)] : []),
      ];

  const formats = plan.canExport ? plan.exportFormats : [];
  const exportItems: PlanItem[] = [
    item(plan.exportWatermark ? f.pdfMarked : f.pdf, formats.includes("pdf")),
    item(f.docx, formats.includes("docx")),
    item(f.citations, formats.includes("citations")),
  ];

  const rows: Record<PlanRowKey, PlanItem[]> = {
    coins,
    documents,
    uploads,
    storage: [yes(f.storage(formatBytes(plan.storageQuotaBytes)))],
    export: exportItems,
    extras: [yes(f.search), item(f.versions(VERSION_LIMIT), plan.versionHistory)],
  };
  return PLAN_ROW_KEYS.map((key) => ({ key, label: PLANS_COPY.rows[key], items: rows[key] }));
}

/** Included feature lines of a tier. */
export function planFeatures(plan: PlanLimits, all: PlanLimits[] = [plan]): string[] {
  return planRows(plan, all).flatMap((r) => r.items.filter((i) => i.included).map((i) => i.text));
}

/** Serialisable package card for client components (upgrade screen). */
export type UpgradePlanCard = { id: string; name: string; tagline: string; price: string; coins: string; monthly: boolean };

export function toPackageCard(pkg: Pick<PackageInfo, "id" | "kind" | "currency" | "priceMinor" | "coins">): UpgradePlanCard {
  return {
    id: pkg.id,
    name: packageName(pkg.id),
    tagline: BILLING_COPY.pricing.taglines[pkg.id] ?? "",
    price: formatMoney(pkg.priceMinor, pkg.currency),
    coins: BILLING_COPY.pricing.coins(pkg.coins.toLocaleString("en-GB")),
    monthly: pkg.kind === "subscription",
  };
}

/** The packages shown side by side on the upgrade screen (naira packages, or the monthly plans abroad). */
export function upgradePlanCards(packages: PackageInfo[], region: "NG" | "INTL" = "NG"): UpgradePlanCard[] {
  // Naira packages and the naira Pro plan for Nigeria; the dollar monthly plans abroad.
  const shown = (p: PackageInfo) => (region === "NG" ? p.kind === "package" || (p.kind === "subscription" && p.currency === "NGN") : p.kind === "subscription" && p.currency === "USD");
  return packages.filter((p) => p.active && shown(p)).map(toPackageCard);
}
