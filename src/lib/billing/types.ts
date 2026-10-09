/** Client-safe billing types shared by the gate, the wallet route and the coin bag. */

export const REASON_CODES = [
  "NEED_UPGRADE",
  "OUT_OF_COINS",
  "BUSY",
  "RESERVE",
  "LIMIT_REACHED",
  "DOC_LOCKED",
  "EXPORT_LOCKED",
  "FILE_TOO_LARGE",
  "QUOTA_FULL",
  "TYPE_NOT_ALLOWED",
  "EMAIL_UNVERIFIED",
  "PAUSED",
  "TOO_FAST",
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];

export type WalletTransaction = {
  id: string;
  action: string;
  coins: number;
  createdAt: string;
};

/** The package's main deliverable and its price, while it has not been written yet. */
export type MainDeliverable = { coins: number; label: string };

export type WalletSummary = {
  /** Feature tier: "free" | "paid". */
  plan: string;
  paid: boolean;
  emailVerified: boolean;
  /** Coins that never expire while the account is active. */
  balance: number;
  /** International monthly plan: this month's pool. */
  month: { remaining: number; pool: number; resetAt: string | null } | null;
  /** Everything spendable now (pool plus balance). */
  total: number;
  /** Coins at the start of the current cycle (the 100 % of the fill meter). */
  cycle: number;
  spent: number;
  /** Low-coin reminder due now (50 or 30), shown once per cycle. */
  reminder: number | null;
  /** Top-ups are offered only to accounts with a paid package or running plan. */
  canTopUp: boolean;
  mainDeliverable: MainDeliverable | null;
  transactions: WalletTransaction[];
};

/** Window event the coin bag listens for; `detail` is a `WalletSummary`. */
export const WALLET_EVENT = "wallet:update";

/** Share of the cycle's coins still left (0–1), for the fill meter. */
export function remainingShare(summary: Pick<WalletSummary, "total" | "cycle">): number {
  if (summary.cycle <= 0) return 0;
  return Math.max(0, Math.min(1, summary.total / summary.cycle));
}

export type MeterTone = "good" | "warn" | "low";

/** Green above 50 %, amber from 30 % to 50 %, red below 30 %. */
export function meterTone(share: number): MeterTone {
  if (share > 0.5) return "good";
  if (share >= 0.3) return "warn";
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
  results: ActionPrice;
  discussion: ActionPrice;
};
