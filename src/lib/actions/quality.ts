"use server";

import { revalidatePath } from "next/cache";
import { QUALITY_COPY } from "@/lib/copy/quality";
import { db } from "@/lib/db";
import { isQualityTier, type QualityTier } from "@/lib/quality/tier";
import { getCurrentUser } from "@/lib/session";

export type QualityTierResult = { ok: true; tier: QualityTier } | { ok: false; message: string };

/** Sets the project's quality level (Coursework or undergraduate, or Postgraduate, research, or publication). Coin prices do not change. */
export async function setQualityTierAction(projectId: string, tier: string): Promise<QualityTierResult> {
  const user = await getCurrentUser();
  if (!user || typeof projectId !== "string" || !isQualityTier(tier)) return { ok: false, message: QUALITY_COPY.tier.failed };
  const { count } = await db.project.updateMany({ where: { id: projectId, userId: user.id }, data: { qualityTier: tier } });
  if (!count) return { ok: false, message: QUALITY_COPY.tier.failed };
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, tier };
}
