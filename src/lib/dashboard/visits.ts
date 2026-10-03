/** Pure rules for `User.lastSeenAt` / `User.lastVisitAt`; the database work is in `data.ts`. */

/** `lastSeenAt` is written at most once per this interval. */
export const SEEN_THROTTLE_MS = 10 * 60 * 1000;
/** A gap this long since the last page load starts a new visit. */
export const VISIT_GAP_MS = 30 * 60 * 1000;

export type VisitState = { lastSeenAt: Date | null; lastVisitAt: Date | null };
export type VisitUpdate = { lastSeenAt: Date; lastVisitAt?: Date };

/**
 * What to write after a page load at `now`, or null when nothing changes.
 * - First load ever: record `lastSeenAt` only (no previous visit yet).
 * - Within 10 minutes of the last write: nothing (throttle).
 * - 10 to 30 minutes: the same visit continues, only `lastSeenAt` moves.
 * - 30 minutes or more: a new visit; the old `lastSeenAt` becomes `lastVisitAt`.
 * `lastVisitAt` therefore only changes when a visit starts, so "since your last visit" is stable during it.
 */
export function planVisitUpdate(state: VisitState, now: Date): VisitUpdate | null {
  if (!state.lastSeenAt) return { lastSeenAt: now };
  const gap = now.getTime() - state.lastSeenAt.getTime();
  if (gap < SEEN_THROTTLE_MS) return null;
  if (gap < VISIT_GAP_MS) return { lastSeenAt: now };
  return { lastSeenAt: now, lastVisitAt: state.lastSeenAt };
}

export function applyVisitUpdate(state: VisitState, update: VisitUpdate | null): VisitState {
  if (!update) return state;
  return { lastSeenAt: update.lastSeenAt, lastVisitAt: update.lastVisitAt ?? state.lastVisitAt };
}
