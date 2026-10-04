import { PLANS_COPY, planName } from "@/lib/copy/plans";
import { VERSION_LIMIT } from "./defaults";
import { formatBytes, formatNaira } from "./format";
import { isPaidPlan, type PlanLimits } from "./logic";

export type PlanRowKey = keyof typeof PLANS_COPY.rows;
export type PlanItem = { text: string; included: boolean };
export type PlanRow = { key: PlanRowKey; label: string; items: PlanItem[] };

/** Row order on every plan card. */
export const PLAN_ROW_KEYS: PlanRowKey[] = ["coins", "topics", "documents", "uploads", "storage", "export", "extras"];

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
 * The rows of a plan card, all from config: what the plan includes and, greyed with a lock, what it does not.
 * `all` (every plan) supplies the upload types a higher plan adds.
 */
export function planRows(plan: PlanLimits, all: PlanLimits[] = [plan]): PlanRow[] {
  const has = (kind: string) => plan.documentKinds.includes(kind);
  const preview = plan.documentPreview;
  const allUploads = [...new Set(all.flatMap((p) => p.uploadKinds))];
  const missingUploads = allUploads.filter((k) => !plan.uploadKinds.includes(k));
  const kinds = plan.uploadKinds.map(uploadLabel);
  const size = formatBytes(plan.maxFileBytes);

  const coins: PlanItem[] = isPaidPlan(plan)
    ? [yes(f.dailyMonthly(plan.dailyCap!, plan.monthlyPool!))]
    : [
        yes(f.freeJoin(plan.freeWallet ?? 0)),
        ...(plan.weeklyTopUp > 0 ? [yes(f.freeWeekly(plan.weeklyTopUp, plan.freeBalanceCap ?? plan.weeklyTopUp))] : []),
      ];

  const documents: PlanItem[] = [
    item(plan.freeDocumentShort ? f.shortDocument : f.reviews, has("lit-review") || has("background")),
    item(preview ? f.itReportPreview : f.itReport, has("it-report")),
    item(preview ? f.fullDocumentPreview : f.fullDocument, has("full-document")),
    item(f.presentation, has("presentation")),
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
    topics: [yes(f.topics(plan.topicLimit))],
    documents,
    uploads,
    storage: [yes(f.storage(formatBytes(plan.storageQuotaBytes)))],
    export: exportItems,
    extras: [yes(f.search), item(f.versions(VERSION_LIMIT), plan.versionHistory)],
  };
  return PLAN_ROW_KEYS.map((key) => ({ key, label: PLANS_COPY.rows[key], items: rows[key] }));
}

/**
 * Rows of `plan` without what `base` already includes ("Everything in Student, plus…"). A row with nothing
 * new keeps its place with no items.
 */
export function rowsBeyond(plan: PlanRow[], base: PlanRow[]): PlanRow[] {
  const included = new Set(base.flatMap((r) => r.items.filter((i) => i.included).map((i) => i.text)));
  return plan.map((row) => ({ ...row, items: row.items.filter((i) => i.included && !included.has(i.text)) }));
}

/** The plan each paid plan builds on, for "Everything in …, plus". */
export function basePlanOf(planId: string): string | null {
  return planId === "pro" ? "student" : null;
}

/** Included feature lines of a plan (upgrade screen), optionally only those beyond `base`. */
export function planFeatures(plan: PlanLimits, all: PlanLimits[] = [plan], base?: PlanLimits): string[] {
  const rows = planRows(plan, all);
  const shown = base ? rowsBeyond(rows, planRows(base, all)) : rows;
  return shown.flatMap((r) => r.items.filter((i) => i.included).map((i) => i.text));
}

/** Percentage saved by the semester pass against paying monthly for the same months. */
export function semesterSaving(plan: Pick<PlanLimits, "priceKobo" | "semesterPriceKobo">, months: number): number {
  const monthly = plan.priceKobo * months;
  if (!monthly || !plan.semesterPriceKobo) return 0;
  return Math.round((1 - plan.semesterPriceKobo / monthly) * 100);
}

/** Serialisable plan card for client components (no bigint). */
export type UpgradePlanCard = { id: string; name: string; tagline: string; price: string; lead?: string; features: string[] };

export function toUpgradePlanCard(plan: PlanLimits, all: PlanLimits[] = [plan]): UpgradePlanCard {
  const baseId = basePlanOf(plan.id);
  const base = baseId ? all.find((p) => p.id === baseId) : undefined;
  return {
    id: plan.id,
    name: planName(plan.id),
    tagline: PLANS_COPY.taglines[plan.id] ?? "",
    price: plan.priceKobo > 0 ? formatNaira(plan.priceKobo) : PLANS_COPY.free,
    ...(base ? { lead: PLANS_COPY.everythingIn(planName(base.id)) } : {}),
    features: planFeatures(plan, all, base),
  };
}

/** The paid plans shown side by side on the upgrade screen. */
export function upgradePlanCards(plans: PlanLimits[]): UpgradePlanCard[] {
  return plans.filter((p) => isPaidPlan(p) && p.priceKobo > 0).map((p) => toUpgradePlanCard(p, plans));
}
