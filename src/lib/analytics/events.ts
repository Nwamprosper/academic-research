/**
 * Product events for the feedback and sharing system (first-party, stored in AnalyticsEvent). Only
 * these names are accepted, and `props` is cut down to a few short, non-content values.
 */
export const ANALYTICS_EVENTS = [
  "prompt_shown",
  "star_selected",
  "share_started",
  "share_completed",
  "share_cancelled",
  "comment_posted",
  "comment_reported",
  "share_page_visited",
  "tab_opened",
  "write_type_chosen",
  "help_me_choose_opened",
  "cost_confirm_shown",
  "cost_confirmed",
  "zero_balance_shown",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

/** Events the browser may send itself; the rest are recorded by the server where the action happens. */
export const CLIENT_EVENTS: readonly AnalyticsEventName[] = [
  "prompt_shown",
  "star_selected",
  "share_started",
  "share_completed",
  "share_cancelled",
  "tab_opened",
  "write_type_chosen",
  "help_me_choose_opened",
  "cost_confirm_shown",
  "cost_confirmed",
  "zero_balance_shown",
];

/** Events are deleted after this many months (nightly cleanup); the privacy policy states the same. */
export const ANALYTICS_RETENTION_MONTHS = 12;

export type EventProps = Record<string, string | number | boolean>;

const MAX_PROPS = 8;
const MAX_KEY = 40;
const MAX_TEXT = 80;

export function isAnalyticsEvent(name: string): name is AnalyticsEventName {
  return (ANALYTICS_EVENTS as readonly string[]).includes(name);
}

/**
 * Keeps at most 8 flat values with simple keys: short strings, finite numbers and booleans. Objects,
 * arrays and long text (which could carry search text or document content) are dropped.
 */
export function cleanProps(input: unknown): EventProps | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out: EventProps = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || key.length > MAX_KEY) continue;
    if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "string" && value.length <= MAX_TEXT) out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

/** A same-site path without query or hash (which could hold tokens), at most 200 characters. */
export function cleanPath(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return null;
  const bare = path.split(/[?#]/)[0];
  return bare.slice(0, 200) || null;
}
