import type { SupportHours } from "@/lib/feedback/config-schema";

/** Lagos is UTC+1 all year. */
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Day of the week (0 = Sunday) and hour in Lagos for an instant. */
export function lagosClock(now: Date): { day: number; hour: number } {
  const local = new Date(now.getTime() + LAGOS_OFFSET_MS);
  return { day: local.getUTCDay(), hour: local.getUTCHours() };
}

/** True while a person answers the chat. */
export function supportOnline(hours: SupportHours, now: Date): boolean {
  const { day, hour } = lagosClock(now);
  return hours.days.includes(day) && hour >= hours.openHour && hour < hours.closeHour;
}

const clock = (h: number) => `${h}:00`;

/** "Every day", "Monday to Friday", or a list such as "Monday, Wednesday and Friday". */
export function daysLabel(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return "Every day";
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (consecutive && sorted.length > 2) return `${DAY_NAMES[sorted[0]]} to ${DAY_NAMES[sorted[sorted.length - 1]]}`;
  const names = sorted.map((d) => DAY_NAMES[d]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Every day, 9:00 to 21:00 (Lagos time)". */
export function hoursLabel(hours: SupportHours): string {
  return `${daysLabel(hours.days)}, ${clock(hours.openHour)} to ${clock(hours.closeHour)} (Lagos time)`;
}
