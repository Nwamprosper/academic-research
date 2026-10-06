/**
 * Pure payment rules (no database or network): references, and the grace, lapse and retention timeline of
 * international monthly plans. Nigerian packages are one-time and never lapse.
 */

/** Failed renewal: days the monthly plan stays usable before it lapses. */
export const GRACE_DAYS = 3;
/** Days after a lapse before uploads are deleted (only when no package is owned). */
export const LAPSE_RETENTION_DAYS = 60;
/** Warning emails, in days before deletion (largest first). */
export const RETENTION_NOTICES = [30, 7] as const;
/** A period that ended this long ago without a renewal lapses (the processor renews on the due date). */
export const RENEWAL_WAIT_MS = 24 * 60 * 60 * 1000;
/** Pending payments younger than this are left to the webhook; the nightly task verifies older ones. */
export const RECONCILE_AFTER_MS = 15 * 60 * 1000;
/** Pending payments older than this are given up as abandoned. */
export const ABANDON_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export type LapseInput = { planStatus: string; planRenewsAt: Date | null; graceUntil: Date | null };

/** A monthly plan lapses when grace is over, or its period ended a day ago without a renewal. */
export function lapseDue(user: LapseInput, now: Date): boolean {
  if (user.planStatus === "lapsed") return false;
  if (user.planStatus === "grace" && user.graceUntil) return user.graceUntil.getTime() <= now.getTime();
  if (!user.planRenewsAt) return false;
  return user.planRenewsAt.getTime() + RENEWAL_WAIT_MS <= now.getTime();
}

export function graceEnd(now: Date): Date {
  return new Date(now.getTime() + GRACE_DAYS * DAY_MS);
}

export function deletionDate(lapsedAt: Date): Date {
  return new Date(lapsedAt.getTime() + LAPSE_RETENTION_DAYS * DAY_MS);
}

/** The warning due now (30 or 7 days before deletion), or null when none is due or it was already sent. */
export function retentionNoticeDue(lapsedAt: Date, lastNotice: number | null, now: Date): number | null {
  const daysLeft = Math.ceil((deletionDate(lapsedAt).getTime() - now.getTime()) / DAY_MS);
  if (daysLeft <= 0) return null;
  const due = RETENTION_NOTICES.filter((days) => daysLeft <= days);
  const notice = due.length ? due[due.length - 1] : null;
  if (notice == null) return null;
  return lastNotice != null && lastNotice <= notice ? null : notice;
}

export function filesDeletionDue(lapsedAt: Date, now: Date): boolean {
  return deletionDate(lapsedAt).getTime() <= now.getTime();
}

/** Our transaction reference: unique, URL safe and within both processors' length limits. */
export function newReference(purpose: "ord" | "sub", random: () => string = () => crypto.randomUUID()): string {
  return `ar_${purpose}_${random().replace(/-/g, "")}`;
}

/** Inactivity expiry: the date coins expire, and whether the 30-day warning is due. */
export function expiryDate(lastActiveAt: Date, months: number): Date {
  const d = new Date(lastActiveAt);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

/** True on the one nightly run that falls 30 days before expiry (the task runs once a day). */
export function expiryWarningDue(lastActiveAt: Date, months: number, now: Date): boolean {
  const left = expiryDate(lastActiveAt, months).getTime() - now.getTime();
  return left > 29 * DAY_MS && left <= 30 * DAY_MS;
}
