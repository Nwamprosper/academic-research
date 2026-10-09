"use server";

import { requireUser } from "@/lib/session";
import { takeRateHit } from "@/lib/security/rate-limit";
import { reportAccuracyProblem } from "@/lib/quality/report";
import { checkPrompt, dismissPrompt, saveRating, type RatingInput } from "@/lib/feedback/rating";
import type { ReviewSite } from "@/lib/feedback/config-schema";

/** True when the rating card should show now (and records that it was shown). */
export async function shouldPromptAction(): Promise<boolean> {
  const user = await requireUser();
  return checkPrompt(user.id).catch(() => false);
}

export async function submitRatingAction(input: RatingInput): Promise<{ ok: boolean; reviewSites: ReviewSite[] }> {
  const user = await requireUser();
  if (!(await takeRateHit("rating", user.id))) return { ok: false, reviewSites: [] };
  const result = await saveRating(user.id, { stars: Number(input?.stars), comment: String(input?.comment ?? "").slice(0, 2000), trigger: String(input?.trigger ?? ""), workType: input?.workType ? String(input.workType) : null }).catch(() => null);
  return result?.ok ? { ok: true, reviewSites: result.reviewSites } : { ok: false, reviewSites: [] };
}

export async function dismissPromptAction(kind: "later" | "never"): Promise<void> {
  const user = await requireUser();
  if (!(await takeRateHit("rating", user.id))) return;
  await dismissPrompt(user.id, kind === "never" ? "never" : "later").catch(() => undefined);
}

/** "Report an accuracy problem": a priority support ticket about one output (or the product, when no output is given). */
export async function reportAccuracyProblemAction(input: { comment: string; outputId?: string | null }): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (!(await takeRateHit("accuracyReport", user.id))) return { ok: false };
  const ok = await reportAccuracyProblem(user, { comment: String(input?.comment ?? ""), outputId: typeof input?.outputId === "string" ? input.outputId : null }).catch(() => false);
  return { ok };
}
