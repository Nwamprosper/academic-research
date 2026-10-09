import "server-only";
import { db } from "@/lib/db";
import { FEEDBACK_CONFIG_DEFAULTS, FEEDBACK_CONFIG_KEYS, resolveFeedbackConfig, siteConfigKey, type FeedbackConfig } from "./config-schema";

const CACHE_MS = 60_000;
let cache: { value: FeedbackConfig; at: number } | null = null;

/** Prompt rules, social handles and caption templates; defaults when unset or unreadable. Cached for a minute. */
export async function getFeedbackConfig(): Promise<FeedbackConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let value = FEEDBACK_CONFIG_DEFAULTS;
  try {
    const rows = await db.siteConfig.findMany({ where: { key: { in: FEEDBACK_CONFIG_KEYS.map(siteConfigKey) } } });
    value = resolveFeedbackConfig(rows);
  } catch (error) {
    console.error(JSON.stringify({ event: "feedback_config.load_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }
  cache = { value, at: Date.now() };
  return value;
}

export function clearFeedbackConfigCache() {
  cache = null;
}
