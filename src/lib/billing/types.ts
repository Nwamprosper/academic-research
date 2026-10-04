/** Client-safe billing types shared by the gate, the wallet route and the coin meter. */

export const REASON_CODES = [
  "NEED_UPGRADE",
  "DAILY_LIMIT",
  "POOL_EMPTY",
  "OUT_OF_COINS",
  "LIMIT_REACHED",
  "DOC_LOCKED",
  "EXPORT_LOCKED",
  "FILE_TOO_LARGE",
  "QUOTA_FULL",
  "TYPE_NOT_ALLOWED",
  "EMAIL_UNVERIFIED",
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];

export type WalletTransaction = {
  id: string;
  action: string;
  coins: number;
  createdAt: string;
};

export type WalletSummary = {
  plan: string;
  paid: boolean;
  emailVerified: boolean;
  /** Paid plans: today's coins. */
  daily: { remaining: number; cap: number; spent: number } | null;
  /** Paid plans: this month's pool. */
  month: { remaining: number; pool: number; spent: number; resetAt: string | null } | null;
  /** Free plan: the balance against its cap, the weekly top-up and when it is next due (ISO, WAT Monday). */
  free: { remaining: number; total: number; spent: number; weeklyTopUp: number; nextTopUpAt: string | null } | null;
  /** ISO time of the next daily refill (midnight WAT), paid plans only. */
  nextRefillAt: string | null;
  transactions: WalletTransaction[];
};

/** Window event the coin meter listens for; `detail` is a `WalletSummary`. */
export const WALLET_EVENT = "wallet:update";

/** Share of the remaining coins on the layer that runs out first (0–1), for the meter colour. */
export function remainingShare(summary: WalletSummary): number {
  const shares: number[] = [];
  if (summary.daily && summary.daily.cap > 0) shares.push(summary.daily.remaining / summary.daily.cap);
  if (summary.month && summary.month.pool > 0) shares.push(summary.month.remaining / summary.month.pool);
  if (summary.free && summary.free.total > 0) shares.push(summary.free.remaining / summary.free.total);
  if (!shares.length) return 0;
  return Math.max(0, Math.min(1, Math.min(...shares)));
}

export type MeterTone = "good" | "warn" | "low";

/** Green above 50 %, amber from 20 % to 50 %, red below 20 %. */
export function meterTone(share: number): MeterTone {
  if (share > 0.5) return "good";
  if (share >= 0.2) return "warn";
  return "low";
}

export type ActionPrice = { coins: number; blocked: { reason: ReasonCode; message: string } | null };

/** Cost previews and blocked states for the next-step bar. */
export type NextStepPricing = {
  plan: string;
  "lit-review": ActionPrice;
  background: ActionPrice;
  summary: Record<"basic" | "detailed" | "academic", ActionPrice>;
  qa: ActionPrice;
  "it-report": ActionPrice;
  presentation: ActionPrice;
};
