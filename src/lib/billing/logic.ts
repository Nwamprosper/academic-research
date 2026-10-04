/**
 * Pure coin and permission rules. No database access: `gate.ts` loads rows, calls these functions
 * and writes the results, so every rule here is unit-tested in isolation.
 */
import { DAILY_RESET_TIMEZONE, DOCUMENT_ACTIONS, FREE_ONE_DOCUMENT_KINDS, type ActionId, type ExportFormat, type PlanDefaults } from "./defaults";
import type { ReasonCode, WalletSummary, WalletTransaction } from "./types";

export type PlanLimits = Omit<PlanDefaults, "id" | "currency" | "documentKinds" | "exportFormats"> & {
  id: string;
  documentKinds: string[];
  exportFormats: string[];
};

export type WalletState = {
  plan: string;
  dailyBalance: number;
  monthBalance: number;
  freeBalance: number;
  spentToday: number;
  spentMonth: number;
  spentTotal: number;
  lastDailyRefillAt: Date | null;
  monthResetAt: Date | null;
  freeGranted: boolean;
  lastWeeklyTopUpAt: Date | null;
};

export type WalletGrant = { action: "grant" | "refill" | "reset" | "top-up"; coins: number; note: string };

export function isPaidPlan(plan: Pick<PlanLimits, "dailyCap" | "monthlyPool">): boolean {
  return plan.dailyCap != null && plan.monthlyPool != null;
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

/** Calendar day ("YYYY-MM-DD") of `date` in the daily reset time zone. */
export function resetDayKey(date: Date, timeZone = DAILY_RESET_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** The next midnight in the reset time zone after `now`. */
export function nextDailyRefill(now: Date, timeZone = DAILY_RESET_TIMEZONE): Date {
  const [y, m, d] = resetDayKey(now, timeZone).split("-").map(Number);
  const localMidnight = Date.UTC(y, m - 1, d + 1);
  return new Date(localMidnight - zoneOffsetMs(new Date(localMidnight), timeZone));
}

/** Monday ("YYYY-MM-DD") of the week containing `date`, in the reset time zone: one weekly top-up per key. */
export function resetWeekKey(date: Date, timeZone = DAILY_RESET_TIMEZONE): string {
  const [y, m, d] = resetDayKey(date, timeZone).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** The next Monday midnight in the reset time zone after `now` (when the next weekly top-up becomes due). */
export function nextWeeklyTopUp(now: Date, timeZone = DAILY_RESET_TIMEZONE): Date {
  const [y, m, d] = resetWeekKey(now, timeZone).split("-").map(Number);
  const localMidnight = Date.UTC(y, m - 1, d + 7);
  return new Date(localMidnight - zoneOffsetMs(new Date(localMidnight), timeZone));
}

/** Whether a weekly top-up has not been applied yet this WAT week (eligibility is checked separately). */
export function weeklyTopUpDue(wallet: Pick<WalletState, "freeGranted" | "lastWeeklyTopUpAt">, plan: Pick<PlanLimits, "weeklyTopUp" | "dailyCap" | "monthlyPool">, now: Date): boolean {
  if (isPaidPlan(plan) || plan.weeklyTopUp <= 0 || !wallet.freeGranted) return false;
  return !wallet.lastWeeklyTopUpAt || resetWeekKey(wallet.lastWeeklyTopUpAt) !== resetWeekKey(now);
}

/** A free account qualifies for the weekly top-up when its email is verified and it was active in the last 30 days. */
export const TOP_UP_ACTIVITY_MS = 30 * 24 * 60 * 60 * 1000;

export function weeklyTopUpEligible(input: { emailVerified: boolean; createdAt: Date; lastSpendAt: Date | null; now: Date }): boolean {
  if (!input.emailVerified) return false;
  const since = input.now.getTime() - TOP_UP_ACTIVITY_MS;
  return input.createdAt.getTime() > since || (input.lastSpendAt != null && input.lastSpendAt.getTime() > since);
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

/**
 * Applies lazy provisioning to a wallet: plan changes, the one-off free grant, the free weekly top-up
 * (once per WAT week, only when `weeklyTopUpEligible`, never above the free balance cap), the daily
 * refill when the WAT day has changed, and the monthly pool reset once `monthResetAt` has passed.
 */
export function refreshWallet(
  wallet: WalletState,
  plan: PlanLimits,
  now: Date,
  options: { weeklyTopUpEligible?: boolean } = {},
): { wallet: WalletState; grants: WalletGrant[]; changed: boolean } {
  const next: WalletState = { ...wallet };
  const grants: WalletGrant[] = [];

  if (isPaidPlan(plan)) {
    const dailyCap = plan.dailyCap!;
    const monthlyPool = plan.monthlyPool!;
    if (next.plan !== plan.id) {
      next.plan = plan.id;
      next.dailyBalance = dailyCap;
      next.monthBalance = monthlyPool;
      next.spentToday = 0;
      next.spentMonth = 0;
      next.lastDailyRefillAt = now;
      next.monthResetAt = addMonths(now, 1);
      grants.push({ action: "reset", coins: monthlyPool, note: `plan:${plan.id}` });
    } else {
      if (next.monthResetAt && now.getTime() >= next.monthResetAt.getTime()) {
        let resetAt = next.monthResetAt;
        while (now.getTime() >= resetAt.getTime()) resetAt = addMonths(resetAt, 1);
        const added = monthlyPool - next.monthBalance;
        next.monthBalance = monthlyPool;
        next.spentMonth = 0;
        next.monthResetAt = resetAt;
        if (added !== 0) grants.push({ action: "reset", coins: added, note: "month" });
      } else if (!next.monthResetAt) {
        next.monthResetAt = addMonths(now, 1);
      }
      if (!next.lastDailyRefillAt || resetDayKey(next.lastDailyRefillAt) !== resetDayKey(now)) {
        const added = dailyCap - next.dailyBalance;
        next.dailyBalance = dailyCap;
        next.spentToday = 0;
        next.lastDailyRefillAt = now;
        if (added > 0) grants.push({ action: "refill", coins: added, note: "daily" });
      }
    }
  } else {
    if (next.plan !== plan.id) {
      next.plan = plan.id;
      next.dailyBalance = 0;
      next.monthBalance = 0;
      next.spentToday = 0;
      next.spentMonth = 0;
      next.lastDailyRefillAt = null;
      next.monthResetAt = null;
    }
    if (!next.freeGranted && (plan.freeWallet ?? 0) > 0) {
      next.freeBalance += plan.freeWallet!;
      next.freeGranted = true;
      // The first weekly top-up comes the Monday after signup.
      next.lastWeeklyTopUpAt = now;
      grants.push({ action: "grant", coins: plan.freeWallet!, note: "free" });
    } else if (options.weeklyTopUpEligible && weeklyTopUpDue(next, plan, now)) {
      const cap = plan.freeBalanceCap ?? Number.POSITIVE_INFINITY;
      const added = Math.max(0, Math.min(plan.weeklyTopUp, cap - next.freeBalance));
      next.freeBalance += added;
      next.lastWeeklyTopUpAt = now;
      if (added > 0) grants.push({ action: "top-up", coins: added, note: "weekly" });
    }
  }

  const changed = (Object.keys(next) as (keyof WalletState)[]).some((key) => {
    const a = next[key];
    const b = wallet[key];
    if (a instanceof Date || b instanceof Date) return (a as Date | null)?.getTime() !== (b as Date | null)?.getTime();
    return a !== b;
  });
  return { wallet: next, grants, changed };
}

export type GateUser = { emailVerified: boolean; planStatus: string; freeDocumentType: string | null };

export type GateInput = {
  action: ActionId;
  cost: number;
  plan: PlanLimits;
  wallet: WalletState;
  user: GateUser;
  /** Coins already reserved by this user's outputs that are still being drafted. */
  reserved?: number;
  /**
   * Coins held by full documents in progress. They come out of the monthly pool (or the free balance)
   * only, never the daily cap, because a full document is charged outside the daily cap.
   */
  reservedPool?: number;
  /** Full documents only: the daily cap is not checked (the monthly pool still is). */
  ignoreDailyCap?: boolean;
  /** A free-plan literature review or background is already being drafted. */
  inFlightDocument?: boolean;
};

/** Formats the plan exports. Rows seeded before formats existed export PDF when `canExport` is set. */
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

/** Whether the user may start `action` now. Order: account, plan status, plan features, coins. */
export function evaluateAction(input: GateInput): GateDecision {
  const { action, cost, plan, wallet, user } = input;
  const reserved = Math.max(0, input.reserved ?? 0);
  const pool = reserved + Math.max(0, input.reservedPool ?? 0);
  const deny = (reason: ReasonCode): GateDecision => ({ ok: false, reason, cost });
  const paid = isPaidPlan(plan);

  if (!user.emailVerified) return deny("EMAIL_UNVERIFIED");
  if (user.planStatus === "lapsed") return deny("NEED_UPGRADE");

  const documentKind = DOCUMENT_ACTIONS[action];
  if (documentKind) {
    if (!plan.documentKinds.includes(documentKind)) return deny("NEED_UPGRADE");
    if (!paid && FREE_ONE_DOCUMENT_KINDS.includes(documentKind) && (user.freeDocumentType || input.inFlightDocument)) return deny("DOC_LOCKED");
  }
  const exportFormat = EXPORT_ACTION_FORMAT[action];
  if (exportFormat && !canExportFormat(plan, exportFormat)) return deny("EXPORT_LOCKED");

  if (cost > 0) {
    if (paid) {
      if (wallet.monthBalance - pool < cost) return deny("POOL_EMPTY");
      if (!input.ignoreDailyCap && wallet.dailyBalance - reserved < cost) return deny("DAILY_LIMIT");
    } else if (wallet.freeBalance - pool < cost) {
      return deny("OUT_OF_COINS");
    }
  }
  return { ok: true, cost };
}

/**
 * Like `applyCharge`, but outside the daily cap: a paid plan's monthly pool only (the daily balance and
 * today's spend are untouched), or the free balance. Same bounded negative: never below `-cost`.
 */
export function applyPoolCharge(wallet: WalletState, plan: Pick<PlanLimits, "dailyCap" | "monthlyPool">, cost: number): WalletState {
  const amount = Math.max(0, Math.round(cost));
  const floor = -amount;
  const next: WalletState = { ...wallet, spentTotal: wallet.spentTotal + amount };
  if (isPaidPlan(plan)) {
    next.monthBalance = Math.max(wallet.monthBalance - amount, Math.min(wallet.monthBalance, floor));
    next.spentMonth = wallet.spentMonth + amount;
  } else {
    next.freeBalance = Math.max(wallet.freeBalance - amount, Math.min(wallet.freeBalance, floor));
  }
  return next;
}

/**
 * Deducts `cost` from the daily cap and the monthly pool together (paid) or from the free balance.
 * A balance may go negative, but never below `-cost`, so a document that was allowed to start is
 * always charged once and never cut off.
 */
export function applyCharge(wallet: WalletState, plan: Pick<PlanLimits, "dailyCap" | "monthlyPool">, cost: number): WalletState {
  const amount = Math.max(0, Math.round(cost));
  const floor = -amount;
  const next: WalletState = { ...wallet, spentTotal: wallet.spentTotal + amount };
  if (isPaidPlan(plan)) {
    next.dailyBalance = Math.max(wallet.dailyBalance - amount, Math.min(wallet.dailyBalance, floor));
    next.monthBalance = Math.max(wallet.monthBalance - amount, Math.min(wallet.monthBalance, floor));
    next.spentToday = wallet.spentToday + amount;
    next.spentMonth = wallet.spentMonth + amount;
  } else {
    next.freeBalance = Math.max(wallet.freeBalance - amount, Math.min(wallet.freeBalance, floor));
  }
  return next;
}

/** Topic (project) limit: null means unlimited. */
export function checkTopicLimit(plan: Pick<PlanLimits, "topicLimit">, projectCount: number): ReasonCode | null {
  if (plan.topicLimit == null) return null;
  return projectCount >= plan.topicLimit ? "LIMIT_REACHED" : null;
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
 * Which monthly allowance an upload counts against. Images always have their own allowance. On a plan
 * whose only document kind is PDF, PDFs use `pdfPerMonth`; on plans with other document kinds (Student:
 * PDF and Word; Pro), PDFs and every other document share `filesPerMonth`.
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

/** Upload rules: type allowed by the plan, size, storage quota and monthly count. */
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
  if (user.planStatus === "lapsed") return "NEED_UPGRADE";
  return checkUpload(plan, request);
}

/** First instant of the current calendar month in the reset time zone (WAT), for monthly counts. */
export function monthStart(now: Date, timeZone = DAILY_RESET_TIMEZONE): Date {
  const [y, m] = resetDayKey(now, timeZone).split("-").map(Number);
  const localMidnight = Date.UTC(y, m - 1, 1);
  return new Date(localMidnight - zoneOffsetMs(new Date(localMidnight), timeZone));
}

/** The wallet as the coin meter shows it. */
export function summariseWallet(
  wallet: WalletState,
  plan: PlanLimits,
  options: { emailVerified: boolean; transactions: WalletTransaction[]; now: Date },
): WalletSummary {
  const paid = isPaidPlan(plan);
  return {
    plan: plan.id,
    paid,
    emailVerified: options.emailVerified,
    daily: paid ? { remaining: wallet.dailyBalance, cap: plan.dailyCap!, spent: wallet.spentToday } : null,
    month: paid
      ? {
          remaining: wallet.monthBalance,
          pool: plan.monthlyPool!,
          spent: wallet.spentMonth,
          resetAt: wallet.monthResetAt?.toISOString() ?? null,
        }
      : null,
    free: paid
      ? null
      : {
          remaining: wallet.freeBalance,
          total: Math.max(plan.freeBalanceCap ?? plan.freeWallet ?? 0, wallet.freeBalance),
          spent: wallet.spentTotal,
          weeklyTopUp: plan.weeklyTopUp,
          nextTopUpAt: plan.weeklyTopUp > 0 ? nextWeeklyTopUp(options.now).toISOString() : null,
        },
    nextRefillAt: paid ? nextDailyRefill(options.now).toISOString() : null,
    transactions: options.transactions,
  };
}
