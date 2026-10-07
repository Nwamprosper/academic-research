/** The date range shown in the admin header (`?range=`), shared by every report. */
export const RANGES = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "mtd", label: "This month" },
] as const;

export type RangeId = (typeof RANGES)[number]["id"];

export type DateRange = { id: RangeId; label: string; from: Date; to: Date; days: number; previousFrom: Date };

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseRange(raw: string | undefined, now = new Date()): DateRange {
  const found = RANGES.find((r) => r.id === raw) ?? RANGES[2];
  const to = now;
  let from: Date;
  const today = watDayKey(now);
  if (found.id === "today") from = new Date(`${today}T00:00:00+01:00`);
  else if (found.id === "mtd") from = new Date(`${today.slice(0, 8)}01T00:00:00+01:00`);
  else from = new Date(now.getTime() - Number.parseInt(found.id, 10) * DAY_MS);
  const span = to.getTime() - from.getTime();
  return { id: found.id, label: found.label, from, to, days: Math.max(1, Math.ceil(span / DAY_MS)), previousFrom: new Date(from.getTime() - span) };
}

const WAT_OFFSET_MS = 60 * 60 * 1000;

/** "2026-10-07" for the day in Lagos (WAT, UTC+1, no daylight saving). */
/** The moment `ms` milliseconds ago. */
export function msAgo(ms: number): Date {
  return new Date(Date.now() - ms);
}

export function watDayKey(d: Date): string {
  return new Date(d.getTime() + WAT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Every WAT day from `from` to `to`, for chart buckets. */
export function watDays(from: Date, to: Date): string[] {
  const out: string[] = [];
  let t = from.getTime();
  const last = watDayKey(to);
  while (out.length < 400) {
    const key = watDayKey(new Date(t));
    if (out[out.length - 1] !== key) out.push(key);
    if (key >= last) break;
    t += DAY_MS;
  }
  return out;
}

/** "7 Oct" from a WAT day key. */
export function shortDay(key: string): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
