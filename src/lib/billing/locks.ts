/**
 * Client-safe helpers that turn plan limits and gate decisions into UI lock states. The server gate
 * stays the authority: these only decide how an option looks and whether a tap opens the upgrade screen.
 */
import { suggestsUpgrade } from "@/lib/copy/coins";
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
