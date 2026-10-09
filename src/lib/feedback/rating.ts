import "server-only";
import { trackEvent } from "@/lib/analytics/track";
import { db } from "@/lib/db";
import { audienceTags } from "./audience";
import { getFeedbackConfig } from "./config";
import { decidePrompt, PROMPT_TRIGGERS, type PromptTrigger } from "./prompt";
import type { ReviewSite } from "./config-schema";

export const COMMENT_MAX = 1000;

/** Counts one successful action (finished writing, export). Never throws: it must not break the action. */
export async function recordSuccess(userId: string): Promise<void> {
  try {
    await db.promptState.upsert({ where: { userId }, create: { userId, successCount: 1 }, update: { successCount: { increment: 1 } } });
  } catch (error) {
    console.error(JSON.stringify({ event: "feedback.success_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }
}

/** Whether to show the rating prompt now. Marks it as shown so a refresh does not ask twice. */
export async function checkPrompt(userId: string, now = new Date()): Promise<boolean> {
  const [state, config] = await Promise.all([db.promptState.findUnique({ where: { userId } }), getFeedbackConfig()]);
  if (!decidePrompt(state, config.promptRules, now).show) return false;
  await db.promptState.upsert({
    where: { userId },
    create: { userId, lastPromptAt: now, promptCount: 1 },
    update: { lastPromptAt: now, promptCount: { increment: 1 }, successCount: 0 },
  });
  return true;
}

export type RatingInput = { stars: number; comment?: string | null; trigger: string; workType?: string | null };

export type RatingResult = { ok: true; reviewSites: ReviewSite[] } | { ok: false };

/** Saves a rating with the account's plan and region tags. The comment is kept only for 1 to 3 stars. */
export async function saveRating(userId: string, input: RatingInput, now = new Date()): Promise<RatingResult> {
  const stars = Math.trunc(input.stars);
  if (!(stars >= 1 && stars <= 5)) return { ok: false };
  const trigger: PromptTrigger = (PROMPT_TRIGGERS as readonly string[]).includes(input.trigger) ? (input.trigger as PromptTrigger) : "manual";
  const tags = await audienceTags(userId);
  if (!tags) return { ok: false };
  const comment = stars <= 3 ? input.comment?.trim().slice(0, COMMENT_MAX) || null : null;
  await db.$transaction([
    db.rating.create({ data: { userId, stars, comment, trigger, workType: input.workType?.slice(0, 40) || null, plan: tags.plan, region: tags.region } }),
    db.promptState.upsert({
      where: { userId },
      create: { userId, lastRatingAt: now, lastStars: stars, lastPromptAt: now },
      update: { lastRatingAt: now, lastStars: stars, successCount: 0, dismissals: 0 },
    }),
  ]);
  await trackEvent("star_selected", { userId, props: { stars, trigger } });
  const config = await getFeedbackConfig();
  return { ok: true, reviewSites: stars >= 4 ? config.reviewSites : [] };
}

/** "Not now" counts toward the stop limit; "Don't ask again" turns prompts off (Quiet mode). */
export async function dismissPrompt(userId: string, kind: "later" | "never"): Promise<void> {
  if (kind === "never") {
    await db.promptState.upsert({ where: { userId }, create: { userId, promptsOff: true }, update: { promptsOff: true } });
    return;
  }
  await db.promptState.upsert({ where: { userId }, create: { userId, dismissals: 1 }, update: { dismissals: { increment: 1 }, successCount: 0 } });
}
