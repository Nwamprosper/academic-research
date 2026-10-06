/**
 * Pure coin and permission rules. No database access: `gate.ts` loads rows, calls these functions
 * and writes the results, so every rule here is unit-tested in isolation.
 */
import { DAILY_RESET_TIMEZONE, DOCUMENT_ACTIONS, FREE_ONE_DOCUMENT_KINDS, type ActionId, type ExportFormat, type PlanDefaults } from "./defaults";
import type { MainDeliverable, ReasonCode, WalletSummary, WalletTransaction } from "./types";

export type PlanLimits = Omit<PlanDefaults, "id" | "documentKinds" | "exportFormats"> & {
  id: string;
  documentKinds: string[];
  exportFormats: string[];
};

/**
 * `balance`: coins that never expire while the account is active (packages, top-ups, seats, the free grant).
 * `monthBalance`: an international plan's monthly pool, spent first and reset at renewal (no roll-over).
 */
export type WalletState = {
  balance: number;
  monthBalance: number;
  monthlyPool: number;
  monthResetAt: Date | null;
  spentMonth: number;
  spentTotal: number;
  freeGranted: boolean;
  cycleCoins: number;
  reminderLevel: number | null;
};

export type WalletGrant = { action: "grant"; reason: "grant"; coins: number; note: string };

/** Any package, activated group seat or running monthly plan. */
export function isPaidPlan(plan: Pick<PlanLimits, "id">): boolean {
  return plan.id !== "free";
}

/** Offset of `timeZone` from UTC at `date`, in milliseconds. */
function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Calendar day ("YYYY-MM-DD") of `date` in the reset time zone. */
export function resetDayKey(date: Date, timeZone = DAILY_RESET_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Same day of month `months` later, clamped to the last day of shorter months. */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function totalCoins(wallet: Pick<WalletState, "balance" | "monthBalance">): number {
  return wallet.balance + Math.max(0, wallet.monthBalance);
}

/** The free grant, once per account (on the first wallet read). Nothing else is provisioned lazily. */
export function refreshWallet(wallet: WalletState, freeGrant: number): { wallet: WalletState; grants: WalletGrant[]; changed: boolean } {
  if (wallet.freeGranted || freeGrant <= 0) return { wallet, grants: [], changed: false };
  const next = startCycle({ ...wallet, balance: wallet.balance + freeGrant, freeGranted: true });
  return { wallet: next, grants: [{ action: "grant", reason: "grant", coins: freeGrant, note: "free" }], changed: true };
}

/** A new cycle (after coins are added): reminders count from the new total again. */
export function startCycle(wallet: WalletState): WalletState {
  return { ...wallet, cycleCoins: totalCoins(wallet), reminderLevel: null };
}

/** Coins added by a purchase, top-up, seat or refund; purchases and top-ups start a new reminder cycle. */
export function addCoins(wallet: WalletState, coins: number, options: { newCycle?: boolean } = {}): WalletState {
  const next = { ...wallet, balance: wallet.balance + Math.max(0, Math.round(coins)) };
  return options.newCycle === false ? next : startCycle(next);
}

/** Monthly plan renewal: the pool is refilled (unused coins do not roll over). */
export function resetMonth(wallet: WalletState, pool: number, resetAt: Date): WalletState {
  return startCycle({ ...wallet, monthBalance: pool, monthlyPool: pool, spentMonth: 0, monthResetAt: resetAt });
}

/** The monthly plan ended: its pool goes, the permanent balance stays. */
export function endMonth(wallet: WalletState): WalletState {
  return { ...wallet, monthBalance: 0, monthlyPool: 0, monthResetAt: null, spentMonth: 0 };
}

export type GateUser = { emailVerified: boolean; planStatus: string; freeDocumentType: string | null };

export type GateInput = {
  action: ActionId;
  cost: number;
  plan: PlanLimits;
  wallet: WalletState;
  user: GateUser;
  /** Coins already held by this user's outputs still being written and by full documents in progress. */
  reserved?: number;
  reservedPool?: number;
  /** A free-tier literature review or background is already being written. */
  inFlightDocument?: boolean;
  /** Another writing job is running on the account (one at a time). */
  busy?: boolean;
  /** Finish-line reserve: coins to keep for the main deliverable while it has not been written. */
  reserve?: number;
};

/** Formats the tier exports. Rows seeded before formats existed export PDF when `canExport` is set. */
export function exportFormatsOf(plan: Pick<PlanLimits, "canExport" | "exportFormats">): string[] {
  if (!plan.canExport) return [];
  return plan.exportFormats?.length ? plan.exportFormats : ["pdf"];
}

export function canExportFormat(plan: Pick<PlanLimits, "canExport" | "exportFormats">, format: ExportFormat): boolean {
  return exportFormatsOf(plan).includes(format);
}

const EXPORT_ACTION_FORMAT: Partial<Record<ActionId, ExportFormat>> = {
  "export-pdf": "pdf",
  "export-docx": "docx",
  "export-citations": "citations",
};

export type GateDecision = { ok: true; cost: number } | { ok: false; reason: ReasonCode; cost: number };

/** Whether the user may start `action` now. Order: account, plan status, features, one at a time, coins, reserve. */
export function evaluateAction(input: GateInput): GateDecision {
  const { action, cost, plan, wallet, user } = input;
  const held = Math.max(0, input.reserved ?? 0) + Math.max(0, input.reservedPool ?? 0);
  const deny = (reason: ReasonCode): GateDecision => ({ ok: false, reason, cost });
  const paid = isPaidPlan(plan);

  if (!user.emailVerified) return deny("EMAIL_UNVERIFIED");
  if (user.planStatus === "lapsed" && !paid) return deny("NEED_UPGRADE");

  const documentKind = DOCUMENT_ACTIONS[action];
  if (documentKind) {
    if (!plan.documentKinds.includes(documentKind)) return deny("NEED_UPGRADE");
    if (!paid && FREE_ONE_DOCUMENT_KINDS.includes(documentKind) && (user.freeDocumentType || input.inFlightDocument)) return deny("DOC_LOCKED");
  }
  const exportFormat = EXPORT_ACTION_FORMAT[action];
  if (exportFormat && !canExportFormat(plan, exportFormat)) return deny("EXPORT_LOCKED");

  if (cost > 0) {
    if (input.busy) return deny("BUSY");
    const available = totalCoins(wallet) - held;
    if (available < cost) return deny("OUT_OF_COINS");
    if ((input.reserve ?? 0) > 0 && available - cost < input.reserve!) return deny("RESERVE");
  }
  return { ok: true, cost };
}

/**
 * Deducts `cost`: the monthly pool first, then the permanent balance. The balance may go negative, but
 * never below `-cost`, so a document that was allowed to start is always charged once and never cut off.
 */
export function applyCharge(wallet: WalletState, cost: number): WalletState {
  const amount = Math.max(0, Math.round(cost));
  const fromMonth = Math.min(Math.max(0, wallet.monthBalance), amount);
  const rest = amount - fromMonth;
  return {
    ...wallet,
    monthBalance: wallet.monthBalance - fromMonth,
    balance: Math.max(wallet.balance - rest, Math.min(wallet.balance, -amount)),
    spentMonth: wallet.spentMonth + fromMonth,
    spentTotal: wallet.spentTotal + amount,
  };
}

/**
 * Low-coin reminder due now: the smallest threshold (50, then 30 percent of the cycle's coins) the balance
 * has reached that was not shown yet this cycle. None at 0 coins (the empty state shows instead).
 */
export function reminderDue(wallet: Pick<WalletState, "balance" | "monthBalance" | "cycleCoins" | "reminderLevel">, thresholds: number[]): number | null {
  const total = totalCoins(wallet);
  if (wallet.cycleCoins <= 0 || total <= 0) return null;
  const percent = (total / wallet.cycleCoins) * 100;
  const reached = [...thresholds].sort((a, b) => b - a).filter((t) => percent <= t);
  const due = reached.length ? reached[reached.length - 1] : null;
  if (due == null) return null;
  return wallet.reminderLevel != null && wallet.reminderLevel <= due ? null : due;
}

export type UploadRequest = {
  /** "pdf" | "image" | "docx" | … */
  kind: string;
  bytes: number;
  storageBytesUsed: number;
  /** Uploads already made this month in the same monthly group (see `uploadGroup`). */
  monthlyCount: number;
};

export type UploadGroup = "image" | "pdf" | "file";

/**
 * Which monthly allowance an upload counts against. Images always have their own allowance. On a tier
 * whose only document kind is PDF, PDFs use `pdfPerMonth`; otherwise PDFs and every other document share
 * `filesPerMonth`.
 */
export function uploadGroup(plan: Pick<PlanLimits, "uploadKinds">, kind: string): UploadGroup {
  if (kind === "image") return "image";
  const documentKinds = plan.uploadKinds.filter((k) => k !== "image");
  if (kind === "pdf" && documentKinds.every((k) => k === "pdf")) return "pdf";
  return "file";
}

/** Upload kinds that count against the same monthly allowance as `kind`. */
export function kindsInGroup(plan: Pick<PlanLimits, "uploadKinds">, kind: string): string[] {
  const group = uploadGroup(plan, kind);
  return plan.uploadKinds.filter((k) => uploadGroup(plan, k) === group);
}

export function monthlyUploadLimit(plan: PlanLimits, kind: string): number {
  const group = uploadGroup(plan, kind);
  return group === "image" ? plan.imagesPerMonth : group === "pdf" ? plan.pdfPerMonth : plan.filesPerMonth;
}

/** Upload rules: type allowed by the tier, size, storage quota and monthly count. */
export function checkUpload(plan: PlanLimits, request: UploadRequest): ReasonCode | null {
  if (!plan.uploadKinds.length) return "NEED_UPGRADE";
  if (!plan.uploadKinds.includes(request.kind)) return "TYPE_NOT_ALLOWED";
  const maxBytes = request.kind === "image" ? plan.maxImageBytes : plan.maxFileBytes;
  if (request.bytes > maxBytes) return "FILE_TOO_LARGE";
  if (BigInt(request.storageBytesUsed + request.bytes) > plan.storageQuotaBytes) return "QUOTA_FULL";
  if (request.monthlyCount >= monthlyUploadLimit(plan, request.kind)) return "LIMIT_REACHED";
  return null;
}

/** Account checks first (verified email, plan not lapsed), then `checkUpload`. */
export function checkUploadAllowed(
  plan: PlanLimits,
  user: Pick<GateUser, "emailVerified" | "planStatus">,
  request: UploadRequest,
): ReasonCode | null {
  if (!plan.uploadKinds.length) return "NEED_UPGRADE";
  if (!user.emailVerified) return "EMAIL_UNVERIFIED";
  if (user.planStatus === "lapsed" && !isPaidPlan(plan)) return "NEED_UPGRADE";
  return checkUpload(plan, request);
}

/** First instant of the current calendar month in the reset time zone (WAT), for monthly counts. */
export function monthStart(now: Date, timeZone = DAILY_RESET_TIMEZONE): Date {
  const [y, m] = resetDayKey(now, timeZone).split("-").map(Number);
  const localMidnight = Date.UTC(y, m - 1, 1);
  return new Date(localMidnight - zoneOffsetMs(new Date(localMidnight), timeZone));
}

/** The wallet as the coin bag shows it. */
export function summariseWallet(
  wallet: WalletState,
  plan: PlanLimits,
  options: {
    emailVerified: boolean;
    transactions: WalletTransaction[];
    thresholds: number[];
    canTopUp: boolean;
    mainDeliverable?: MainDeliverable | null;
  },
): WalletSummary {
  const total = totalCoins(wallet);
  const cycle = Math.max(wallet.cycleCoins, total);
  return {
    plan: plan.id,
    paid: isPaidPlan(plan),
    emailVerified: options.emailVerified,
    balance: wallet.balance,
    month: wallet.monthlyPool > 0 ? { remaining: wallet.monthBalance, pool: wallet.monthlyPool, resetAt: wallet.monthResetAt?.toISOString() ?? null } : null,
    total,
    cycle,
    spent: wallet.spentTotal,
    reminder: reminderDue(wallet, options.thresholds),
    canTopUp: options.canTopUp,
    mainDeliverable: options.mainDeliverable ?? null,
    transactions: options.transactions,
  };
}
