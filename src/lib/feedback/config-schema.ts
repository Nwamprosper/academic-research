import { z } from "zod";

/**
 * Remote config for the feedback and sharing system, edited in the admin area (Settings) without a
 * redeploy. Defaults follow the build brief; every saved value is checked against these schemas.
 */

export const PROMPT_RULES_DEFAULTS = {
  /** Master switch for the rating prompt. */
  enabled: true,
  /** Successful actions before the first prompt. */
  firstAfterSuccesses: 1,
  /** After "Not now": ask again only after this many more successful actions… */
  retryAfterSuccesses: 3,
  /** …and at least this many days later. */
  retryAfterDays: 7,
  /** After a rating: no prompt for this many days (unless a major update ships). */
  afterRatingDays: 60,
  /** "Not now" taps before prompts stop for good. */
  maxDismissals: 3,
  /** Never prompt in the first seconds of a visit. */
  sessionGraceSeconds: 60,
};

export type PromptRules = typeof PROMPT_RULES_DEFAULTS;

const count = (max: number) => z.number().int().min(0).max(max);

export const promptRulesSchema = z.object({
  enabled: z.boolean(),
  firstAfterSuccesses: count(50).min(1),
  retryAfterSuccesses: count(50),
  retryAfterDays: count(365),
  afterRatingDays: count(730),
  maxDismissals: count(10).min(1),
  sessionGraceSeconds: count(3600),
});

export const SOCIAL_PLATFORMS = ["x", "facebook", "instagram", "linkedin", "tiktok", "youtube", "whatsapp", "threads"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export type SocialHandle = { platform: SocialPlatform; handle: string; url: string };

export const socialHandlesSchema = z
  .array(
    z.object({
      platform: z.enum(SOCIAL_PLATFORMS),
      handle: z.string().trim().min(1).max(60),
      url: z
        .string()
        .trim()
        .max(300)
        .url()
        .refine((u) => u.startsWith("https://"), "https only"),
    }),
  )
  .max(SOCIAL_PLATFORMS.length)
  .refine((list) => new Set(list.map((h) => h.platform)).size === list.length, "one handle per platform");

/** An outside review page (Trustpilot, Google and so on), offered after a 4 or 5 star rating. Empty until the owner adds one. */
export type ReviewSite = { name: string; url: string };

export const reviewSitesSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(40),
      url: z
        .string()
        .trim()
        .max(300)
        .url()
        .refine((u) => u.startsWith("https://"), "https only"),
    }),
  )
  .max(5);

/** Placeholders a caption template may use; anything else in braces is refused. */
export const CAPTION_PLACEHOLDERS = ["count", "handle"] as const;

/**
 * Wording a caption must never contain: rewards for posting (review platforms ban them) and accuracy
 * promises no tool can keep.
 */
const FORBIDDEN_CAPTION = /\b(coins?|discount|free upgrade|reward|bonus|100\s?%|guarantee)/i;

const captionSchema = z
  .string()
  .trim()
  .min(10)
  .max(240)
  .refine((t) => !FORBIDDEN_CAPTION.test(t), "no rewards or accuracy promises")
  .refine((t) => [...t.matchAll(/\{(\w+)\}/g)].every((m) => (CAPTION_PLACEHOLDERS as readonly string[]).includes(m[1])), "unknown placeholder");

export const captionTemplatesSchema = z.array(captionSchema).min(1).max(30);

/**
 * First-person, honest starting points; the share flow fills in the user's real activity and the user
 * edits before posting. Keywords are placeholders until the target SEO keywords are confirmed.
 */
export const CAPTION_TEMPLATE_DEFAULTS = [
  "Just tried {handle} for the first time and it made my reading much easier. #Libresci",
  "Summarised {count} papers this week with {handle}. Saved me hours on my literature review. #Libresci #AcademicResearch",
  "My research workflow just got a lot lighter, thanks to {handle}. #Libresci",
  "Finished my literature review faster than I expected with {handle}. #Libresci #LiteratureReview",
  "First export done on {handle}, and it went well. I will keep using it. #Libresci",
];

/**
 * When a person answers the chat, in Lagos time (WAT, UTC+1, no daylight saving). `days` uses 0 for Sunday
 * to 6 for Saturday; `closeHour` is exclusive (21 means until 21:00).
 */
export type SupportHours = { days: number[]; openHour: number; closeHour: number };

export const SUPPORT_HOURS_DEFAULTS: SupportHours = { days: [0, 1, 2, 3, 4, 5, 6], openHour: 9, closeHour: 21 };

export const supportHoursSchema = z
  .object({
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
    openHour: z.number().int().min(0).max(23),
    closeHour: z.number().int().min(1).max(24),
  })
  .refine((h) => h.closeHour > h.openHour, "closes after it opens");

export const FEEDBACK_CONFIG_KEYS = ["promptRules", "socialHandles", "captionTemplates", "supportHours", "reviewSites"] as const;
export type FeedbackConfigKey = (typeof FEEDBACK_CONFIG_KEYS)[number];

export type FeedbackConfig = {
  promptRules: PromptRules;
  socialHandles: SocialHandle[];
  captionTemplates: string[];
  supportHours: SupportHours;
  reviewSites: ReviewSite[];
};

export const FEEDBACK_CONFIG_DEFAULTS: FeedbackConfig = {
  promptRules: PROMPT_RULES_DEFAULTS,
  socialHandles: [],
  captionTemplates: CAPTION_TEMPLATE_DEFAULTS,
  supportHours: SUPPORT_HOURS_DEFAULTS,
  reviewSites: [],
};

const SCHEMAS = {
  promptRules: promptRulesSchema,
  socialHandles: socialHandlesSchema,
  captionTemplates: captionTemplatesSchema,
  supportHours: supportHoursSchema,
  reviewSites: reviewSitesSchema,
} as const;

/** The stored row key for one feedback setting (SiteConfig). */
export const siteConfigKey = (key: FeedbackConfigKey) => `feedback.${key}`;

export function isFeedbackConfigKey(key: string): key is FeedbackConfigKey {
  return (FEEDBACK_CONFIG_KEYS as readonly string[]).includes(key);
}

/** A checked value, or null when it does not match the setting's shape. */
export function parseFeedbackValue<K extends FeedbackConfigKey>(key: K, value: unknown): FeedbackConfig[K] | null {
  const result = SCHEMAS[key].safeParse(value);
  return result.success ? (result.data as FeedbackConfig[K]) : null;
}

/** Stored rows → full config. A missing or invalid row falls back to its default, never to a broken value. */
export function resolveFeedbackConfig(rows: { key: string; value: unknown }[]): FeedbackConfig {
  const config: FeedbackConfig = structuredClone(FEEDBACK_CONFIG_DEFAULTS);
  for (const key of FEEDBACK_CONFIG_KEYS) {
    const row = rows.find((r) => r.key === siteConfigKey(key));
    if (!row) continue;
    const parsed = parseFeedbackValue(key, row.value);
    if (parsed) (config as Record<FeedbackConfigKey, unknown>)[key] = parsed;
  }
  return config;
}

/** Admin textarea: one handle per line as "platform | handle | https://…". */
export function parseHandlesText(text: string): unknown[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [platform = "", handle = "", url = ""] = line.split("|").map((p) => p.trim());
      return { platform: platform.toLowerCase(), handle, url };
    });
}

export function formatHandlesText(handles: SocialHandle[]): string {
  return handles.map((h) => `${h.platform} | ${h.handle} | ${h.url}`).join("\n");
}

/** Admin textarea: one caption template per line. */
export function parseTemplatesText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Admin textarea: one review site per line as "name | https://…". */
export function parseReviewSitesText(text: string): unknown[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name = "", url = ""] = line.split("|").map((p) => p.trim());
      return { name, url };
    });
}

export function formatReviewSitesText(sites: ReviewSite[]): string {
  return sites.map((s) => `${s.name} | ${s.url}`).join("\n");
}
