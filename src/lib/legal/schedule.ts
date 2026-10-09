/** Users are emailed at least this many days before a material change to a live document takes effect. */
export const NOTICE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

export type PublishOutcome = { ok: true; status: "active" | "scheduled" } | { ok: false; error: "NOTICE"; earliest: Date };

/** The first effective date a material change published at `now` may have (midnight UTC, at least 14 days on). */
export function earliestEffective(now: Date): Date {
  const day = new Date(now.getTime() + NOTICE_DAYS * DAY_MS);
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  return new Date(midnight < day.getTime() ? midnight + DAY_MS : midnight);
}

/**
 * What publishing does: a version dated in the future is scheduled (it goes live on its date), otherwise it
 * goes live now. A material change to a document users have already accepted needs the full notice period,
 * so users can be emailed before it takes effect; the first version of a document needs none.
 */
export function publishOutcome(doc: { material: boolean; effectiveAt: Date }, hasLiveVersion: boolean, now: Date): PublishOutcome {
  if (doc.material && hasLiveVersion) {
    const earliest = earliestEffective(now);
    if (doc.effectiveAt.getTime() < earliest.getTime()) return { ok: false, error: "NOTICE", earliest };
  }
  return { ok: true, status: doc.effectiveAt.getTime() > now.getTime() ? "scheduled" : "active" };
}
