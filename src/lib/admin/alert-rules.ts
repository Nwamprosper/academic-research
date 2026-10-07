/** Pure decisions for the alerts engine (thresholds and dedupe), kept separate so they can be tested. */

export type Severity = "info" | "warning" | "critical";
export type AlertInput = { type: string; severity: Severity; title: string; dedupeKey: string; data?: Record<string, unknown> };
export type ExistingAlert = { id: string; status: string; severity: string; snoozedUntil: Date | null };

/**
 * One open alert per dedupe key: a new key creates a row, an open row is refreshed, a snoozed row stays
 * quiet until its snooze ends (then reopens), and a rise to critical reopens a snoozed row at once.
 */
export function dedupeDecision(existing: ExistingAlert | null, input: AlertInput, now: Date): "create" | "refresh" | "reopen" | "quiet" {
  if (!existing) return "create";
  if (existing.status === "open") return "refresh";
  if (existing.status === "snoozed") {
    const escalated = input.severity === "critical" && existing.severity !== "critical";
    if (escalated || !existing.snoozedUntil || existing.snoozedUntil.getTime() <= now.getTime()) return "reopen";
    return "quiet";
  }
  return "create";
}

/** Spend against a cap: warning from 80%, critical from 100%. */
export function spendSeverity(pct: number | null): Severity | null {
  if (pct == null) return null;
  if (pct >= 100) return "critical";
  if (pct >= 80) return "warning";
  return null;
}

/** Provider errors: at least 10 runs in the hour and over 20% failed. */
export function errorRateHigh(failed: number, total: number): boolean {
  return total >= 10 && failed / total > 0.2;
}

/** Reference checks: at least 10 finished runs in a day and over 15% held back as unverified. */
export function verificationLow(flagged: number, finished: number): boolean {
  return finished >= 10 && flagged / finished > 0.15;
}

/** Coin burn: the last hour spent over 3 times the average hour of the past week, and at least 500 coins. */
export function burnSpike(lastHour: number, weekTotal: number): boolean {
  const avg = weekTotal / (7 * 24);
  return lastHour >= 500 && lastHour > avg * 3;
}

/** Renewal failures rising: at least 3 this week and more than the week before. */
export function renewalsRising(thisWeek: number, lastWeek: number): boolean {
  return thisWeek >= 3 && thisWeek > lastWeek;
}
