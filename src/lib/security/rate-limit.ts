import "server-only";
import { db } from "@/lib/db";
import { saltedHash } from "./hash";

const MINUTE = 60_000;

/**
 * Every rate limit in one place: at most `limit` counted requests per subject in the trailing window.
 * Sign-in counts failed attempts only; the rest count every request.
 */
export const RATE_LIMITS = {
  /** Failed sign-ins per email address. */
  loginEmail: { limit: 8, windowMs: 15 * MINUTE },
  /** Failed sign-ins per network (IP hash). */
  loginIp: { limit: 30, windowMs: 15 * MINUTE },
  /** New accounts per network. */
  register: { limit: 5, windowMs: 60 * MINUTE },
  /** Password-reset requests per email address and per network. */
  resetEmail: { limit: 3, windowMs: 60 * MINUTE },
  resetIp: { limit: 10, windowMs: 60 * MINUTE },
  /** Checkouts started per user. */
  checkout: { limit: 10, windowMs: 10 * MINUTE },
  /** Pieces of writing started per user (every coin reservation). */
  writing: { limit: 20, windowMs: 10 * MINUTE },
  /** Withdrawal requests per user, valid or not. */
  withdrawal: { limit: 5, windowMs: 60 * MINUTE },
  /** Searches run per user. */
  search: { limit: 30, windowMs: MINUTE },
  /** Statistics computed (and datasets read) per user. */
  analysis: { limit: 30, windowMs: 10 * MINUTE },
  /** Private comments from the Help Centre, per account or network. */
  privateComment: { limit: 5, windowMs: 60 * MINUTE },
  /** Accuracy problem reports, per account. */
  accuracyReport: { limit: 5, windowMs: 60 * MINUTE },
  /** Ratings and prompt answers, per account. */
  rating: { limit: 10, windowMs: 60 * MINUTE },
  /** Product events sent by the browser, per account or network. */
  analytics: { limit: 60, windowMs: 10 * MINUTE },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

/** Hits are kept this long, which must cover the longest window. */
export const HIT_RETENTION_MS = 24 * 60 * MINUTE;

export function rateKey(name: RateLimitName, subject: string): string {
  return `${name}:${saltedHash(`rate:${subject.trim().toLowerCase()}`)}`;
}

/** Whether the subject is already at the limit (nothing is counted). A missing subject is never limited. */
export async function isRateLimited(name: RateLimitName, subject: string | null | undefined, now = Date.now()): Promise<boolean> {
  if (!subject) return false;
  const { limit, windowMs } = RATE_LIMITS[name];
  const count = await db.rateLimitHit.count({ where: { key: rateKey(name, subject), createdAt: { gt: new Date(now - windowMs) } } });
  return count >= limit;
}

/** Counts one request. */
export async function recordRateHit(name: RateLimitName, subject: string | null | undefined): Promise<void> {
  if (!subject) return;
  await db.rateLimitHit.create({ data: { key: rateKey(name, subject) } });
}

/** Checks and counts in one step: false when the subject is at the limit (the request is not counted). */
export async function takeRateHit(name: RateLimitName, subject: string | null | undefined): Promise<boolean> {
  if (await isRateLimited(name, subject)) {
    console.warn(JSON.stringify({ event: "security.rate_limited", limit: name }));
    return false;
  }
  await recordRateHit(name, subject);
  return true;
}

/** Forgets the subject's hits (a successful sign-in clears its failed attempts). */
export async function clearRateHits(name: RateLimitName, subject: string | null | undefined): Promise<void> {
  if (!subject) return;
  await db.rateLimitHit.deleteMany({ where: { key: rateKey(name, subject) } });
}

/** Nightly: hits older than the longest window. */
export async function deleteOldRateHits(now = new Date()): Promise<number> {
  const { count } = await db.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - HIT_RETENTION_MS) } } });
  return count;
}
