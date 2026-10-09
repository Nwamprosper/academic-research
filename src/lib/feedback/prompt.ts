import type { PromptRules } from "./config-schema";

export const PROMPT_TRIGGERS = ["export", "summary", "task", "manual"] as const;
export type PromptTrigger = (typeof PROMPT_TRIGGERS)[number];

export type PromptStateLike = {
  successCount: number;
  lastPromptAt: Date | null;
  lastRatingAt: Date | null;
  dismissals: number;
  promptsOff: boolean;
};

export type PromptDecision = { show: true } | { show: false; reason: "off" | "quiet" | "dismissed" | "rated" | "not-enough" | "cooldown" };

const DAY_MS = 86_400_000;

/**
 * Whether to ask for a rating now. Quiet mode and the master switch always win; after a rating nothing
 * is asked for `afterRatingDays`; after "Not now" it takes more successes and more days; after
 * `maxDismissals` it stops for good. Pure: the caller loads the state and rules.
 */
export function decidePrompt(state: PromptStateLike | null, rules: PromptRules, now: Date): PromptDecision {
  if (!rules.enabled) return { show: false, reason: "off" };
  const s = state ?? { successCount: 0, lastPromptAt: null, lastRatingAt: null, dismissals: 0, promptsOff: false };
  if (s.promptsOff) return { show: false, reason: "quiet" };
  if (s.dismissals >= rules.maxDismissals) return { show: false, reason: "dismissed" };
  if (s.lastRatingAt && now.getTime() - s.lastRatingAt.getTime() < rules.afterRatingDays * DAY_MS) return { show: false, reason: "rated" };
  if (!s.lastPromptAt) return s.successCount >= rules.firstAfterSuccesses ? { show: true } : { show: false, reason: "not-enough" };
  if (s.successCount < rules.retryAfterSuccesses) return { show: false, reason: "not-enough" };
  if (now.getTime() - s.lastPromptAt.getTime() < rules.retryAfterDays * DAY_MS) return { show: false, reason: "cooldown" };
  return { show: true };
}

/** Stars 1 to 3 ask what went wrong (private); 4 and 5 may be offered the outside review sites. */
export const isLowRating = (stars: number) => stars <= 3;
export const offersReviewSites = (stars: number) => stars >= 4;
