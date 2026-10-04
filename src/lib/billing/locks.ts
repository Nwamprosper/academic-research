/**
 * Client-safe helpers that turn plan limits and gate decisions into UI lock states. The server gate
 * stays the authority: these only decide how an option looks and whether a tap opens the upgrade screen.
 */
import { suggestsUpgrade } from "@/lib/copy/coins";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { HIGHER_DEGREE_WORK_TYPES, type WorkType } from "@/lib/work-types";
import type { ExportFormat } from "./defaults";
import { canExportFormat } from "./logic";
import type { ActionPrice, ReasonCode } from "./types";

/** "open": usable now; "locked": not in the plan (upgrade); "coming-soon": in the plan, feature not built yet. */
export type LockState = "open" | "locked" | "coming-soon";

/** Reasons where a tap opens the upgrade screen rather than only showing a message. */
const UPGRADE_SCREEN_REASONS = new Set<ReasonCode>(["OUT_OF_COINS", "POOL_EMPTY", "DOC_LOCKED", "NEED_UPGRADE", "EXPORT_LOCKED"]);

export function opensUpgradeScreen(reason: ReasonCode | null | undefined, plan?: string): boolean {
  return Boolean(reason && UPGRADE_SCREEN_REASONS.has(reason) && suggestsUpgrade(reason, plan));
}

/** A document option the Free plan has already used (the either-or rule). */
export function isDocumentUsed(price: ActionPrice | undefined): boolean {
  return price?.blocked?.reason === "DOC_LOCKED";
}

/** Whether a blocked option should show a lock icon (plan feature) rather than a coins message. */
export function isPlanLocked(price: ActionPrice | undefined): boolean {
  const reason = price?.blocked?.reason;
  return reason === "DOC_LOCKED" || reason === "NEED_UPGRADE" || reason === "EXPORT_LOCKED";
}

/** IT report or presentation: locked on plans without it; otherwise open (coins are checked like any document). */
export function documentState(price: ActionPrice | undefined): LockState {
  if (!price || price.blocked?.reason === "NEED_UPGRADE") return "locked";
  return "open";
}

export const itReportState = documentState;

/** PDF export on the output page: locked without export in the plan or while the plan has lapsed. */
export function exportState(plan: { canExport: boolean }, planStatus?: string | null): LockState {
  return plan.canExport && planStatus !== "lapsed" ? "open" : "locked";
}

/** One export format (PDF, Word, citations): locked when the plan does not include it or has lapsed. */
export function exportFormatState(
  plan: { canExport: boolean; exportFormats: string[] },
  format: ExportFormat,
  planStatus?: string | null,
): LockState {
  return canExportFormat(plan, format) && planStatus !== "lapsed" ? "open" : "locked";
}

/** Version history on the output page (Pro). */
export function versionHistoryState(plan: { versionHistory: boolean }): LockState {
  return plan.versionHistory ? "open" : "locked";
}

/**
 * Work types the plan cannot start: the guided IT report or presentation without its document kind, and
 * on Free (no daily cap) the higher degrees, which stay locked there for every kind of work.
 */
export function lockedWorkTypes(plan: { documentKinds: string[]; dailyCap: number | null }): WorkType[] {
  const locked: WorkType[] = [];
  if (!plan.documentKinds.includes("it-report")) locked.push("it-report");
  if (!plan.documentKinds.includes("presentation")) locked.push("presentation");
  if (plan.dailyCap == null && !plan.documentKinds.includes("full-higher-degree")) locked.push(...HIGHER_DEGREE_WORK_TYPES);
  return locked;
}

/** Opening sentence of the upgrade screen for a locked work type. */
export function workTypeUpgradeMessage(workType: WorkType): string {
  if (workType === "presentation") return UPGRADE_COPY.friction.presentation;
  if (HIGHER_DEGREE_WORK_TYPES.has(workType)) return UPGRADE_COPY.friction.higherDegree;
  return UPGRADE_COPY.reasons.NEED_UPGRADE ?? UPGRADE_COPY.intro;
}

/** Upload entry on the project page: locked without upload kinds; otherwise the Files section is open. */
export function uploadState(plan: { uploadKinds: string[] }): LockState {
  return plan.uploadKinds.length ? "open" : "locked";
}

/** The free document just finished and the one-off upgrade screen has not been shown yet. */
export function freeDocumentPromptDue(input: {
  paid: boolean;
  promptShownAt: Date | string | null;
  coinAction: string | null;
  status: string;
}): boolean {
  if (input.paid || input.promptShownAt) return false;
  if (input.status !== "complete" && input.status !== "flagged") return false;
  return input.coinAction === "lit-review-short" || input.coinAction === "lit-review" || input.coinAction === "background";
}
