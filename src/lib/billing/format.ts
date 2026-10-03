import { DAILY_RESET_TIMEZONE } from "./defaults";

/** "NGN 7,500" from kobo. */
export function formatNaira(kobo: number): string {
  const naira = kobo / 100;
  return `NGN ${naira.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/** "Sun 4 Oct, 00:00 WAT" */
export function formatRefillTime(iso: string): string {
  const text = new Intl.DateTimeFormat("en-GB", {
    timeZone: DAILY_RESET_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return `${text} WAT`;
}

/** "3 November 2026" */
export function formatResetDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: DAILY_RESET_TIMEZONE, dateStyle: "long" }).format(new Date(iso));
}

/** "3 Oct, 14:05" in WAT */
export function formatTransactionTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DAILY_RESET_TIMEZONE,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const KB = 1024;

/** "500 MB", "3 GB" */
export function formatBytes(bytes: number | bigint): string {
  const n = Number(bytes);
  if (n >= KB ** 3) return `${Math.round((n / KB ** 3) * 10) / 10} GB`;
  if (n >= KB ** 2) return `${Math.round(n / KB ** 2)} MB`;
  return `${Math.round(n / KB)} KB`;
}
