"use server";

import { getPlanConfig } from "@/lib/billing/config";
import { canExport } from "@/lib/billing/gate";
import type { ReasonCode } from "@/lib/billing/types";
import { reasonMessage } from "@/lib/copy/coins";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

/**
 * Placeholder results for features that arrive later in Phase 3. The server rejects locked plans with
 * a reason code (never trusting the button state); allowed plans get "coming soon" until 3C / 3E
 * replace these actions with the real export and upload flows.
 */
export type LockedFeatureResult =
  | { ok: false; reason: ReasonCode; message: string }
  | { ok: false; comingSoon: true; message: string };

const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 64;

/**
 * Export permission for a locked export button (Free: EXPORT_LOCKED; lapsed: NEED_UPGRADE). The export
 * itself runs through POST /api/projects/[id]/outputs/[outputId]/export, which checks again.
 */
export async function exportPdfAction(outputId: string): Promise<LockedFeatureResult | { ok: true }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "NEED_UPGRADE", message: OUTPUT_COPY.errors.unauthorised };
  if (!isId(outputId)) return { ok: false, reason: "NEED_UPGRADE", message: OUTPUT_COPY.errors.notFound };
  const output = await db.generation.findFirst({ where: { id: outputId, userId: user.id }, select: { id: true } });
  if (!output) return { ok: false, reason: "NEED_UPGRADE", message: OUTPUT_COPY.errors.notFound };
  const check = await canExport(user.id);
  if (!check.ok) return { ok: false, reason: check.reason, message: check.message };
  return { ok: true };
}

/** File uploads into a project (3C). */
export async function startUploadAction(projectId: string): Promise<LockedFeatureResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "NEED_UPGRADE", message: OUTPUT_COPY.errors.unauthorised };
  if (!isId(projectId)) return { ok: false, reason: "NEED_UPGRADE", message: OUTPUT_COPY.errors.projectNotFound };
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id }, select: { id: true } });
  if (!project) return { ok: false, reason: "NEED_UPGRADE", message: OUTPUT_COPY.errors.projectNotFound };
  const plan = await getPlanConfig(user.plan);
  if (user.planStatus === "lapsed" || plan.uploadKinds.length === 0) {
    return { ok: false, reason: "NEED_UPGRADE", message: reasonMessage("NEED_UPGRADE", plan.id) };
  }
  return { ok: false, comingSoon: true, message: UPGRADE_COPY.uploadComingSoon };
}

/** Records that the one-off upgrade screen after the free document was shown. */
export async function markFreeUpgradePromptShownAction(): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false };
  await db.user.updateMany({ where: { id: user.id, freeUpgradePromptAt: null }, data: { freeUpgradePromptAt: new Date() } });
  return { ok: true };
}
