import "server-only";
import { Prisma, type CoinWallet } from "@/generated/prisma/client";
import { reasonMessage } from "@/lib/copy/coins";
import { db } from "@/lib/db";
import { getActionCost, getPlanConfig } from "./config";
import { DOCUMENT_ACTIONS, FREE_ONE_DOCUMENT_KINDS, type ActionId } from "./defaults";
import { GateError } from "./errors";
import {
  applyCharge,
  checkTopicLimit,
  evaluateAction,
  isPaidPlan,
  refreshWallet,
  summariseWallet,
  TOP_UP_ACTIVITY_MS,
  weeklyTopUpDue,
  weeklyTopUpEligible,
  type GateUser,
  type PlanLimits,
  type WalletGrant,
  type WalletState,
} from "./logic";
import type { ActionPrice, ReasonCode, WalletSummary } from "./types";

type Client = typeof db | Prisma.TransactionClient;

/** Outputs still being drafted hold their coins; after this long they count as interrupted. */
const RESERVATION_MS = 15 * 60 * 1000;
const IN_FLIGHT = ["pending", "streaming", "validating"];
const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export { GateError };

type BillingUser = GateUser & { id: string; plan: string; createdAt?: Date | null };

async function loadUser(client: Client, userId: string): Promise<BillingUser> {
  const user = await client.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, plan: true, planStatus: true, emailVerified: true, freeDocumentType: true, createdAt: true },
  });
  return { ...user, emailVerified: user.emailVerified !== null };
}

function toState(row: CoinWallet): WalletState {
  return {
    plan: row.plan,
    dailyBalance: row.dailyBalance,
    monthBalance: row.monthBalance,
    freeBalance: row.freeBalance,
    spentToday: row.spentToday,
    spentMonth: row.spentMonth,
    spentTotal: row.spentTotal,
    lastDailyRefillAt: row.lastDailyRefillAt,
    monthResetAt: row.monthResetAt,
    freeGranted: row.freeGranted,
    lastWeeklyTopUpAt: row.lastWeeklyTopUpAt,
  };
}

/** Checked only when a top-up is due this week: verified email and activity (signup or a spend) in the last 30 days. */
async function topUpEligible(client: Client, user: BillingUser, now: Date): Promise<boolean> {
  if (!user.emailVerified) return false;
  const createdAt = user.createdAt ?? new Date(0);
  if (weeklyTopUpEligible({ emailVerified: true, createdAt, lastSpendAt: null, now })) return true;
  const lastSpend = await client.coinTransaction.findFirst({
    where: { userId: user.id, coins: { lt: 0 }, createdAt: { gt: new Date(now.getTime() - TOP_UP_ACTIVITY_MS) } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return weeklyTopUpEligible({ emailVerified: true, createdAt, lastSpendAt: lastSpend?.createdAt ?? null, now });
}

export function balances(state: WalletState) {
  return { daily: state.dailyBalance, month: state.monthBalance, free: state.freeBalance };
}

async function ensureWalletRow(client: Client, userId: string): Promise<CoinWallet> {
  // A new wallet is provisioned for no plan, so the first refresh grants the plan's coins once.
  return client.coinWallet.upsert({ where: { userId }, create: { userId, plan: "" }, update: {} });
}

async function writeGrants(client: Client, userId: string, grants: WalletGrant[], state: WalletState) {
  if (!grants.length) return;
  await client.coinTransaction.createMany({
    data: grants.map((g) => ({ userId, action: g.action, coins: g.coins, note: g.note, balanceAfter: balances(state) })),
  });
}

export type LoadedWallet = { state: WalletState; plan: PlanLimits; user: BillingUser };

/**
 * The user's wallet, created on first use and refreshed lazily: the free grant (once), the daily
 * refill when the WAT day changed, the monthly reset, and re-provisioning after a plan change.
 * Updates are conditional on the row being unchanged, so concurrent reads never grant twice.
 */
export async function getWallet(userId: string, client: Client = db): Promise<LoadedWallet> {
  const user = await loadUser(client, userId);
  const plan = await getPlanConfig(user.plan);
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await ensureWalletRow(client, userId);
    const now = new Date();
    const state = toState(row);
    const eligible = weeklyTopUpDue(state, plan, now) ? await topUpEligible(client, user, now) : false;
    const refreshed = refreshWallet(state, plan, now, { weeklyTopUpEligible: eligible });
    if (!refreshed.changed) return { state: refreshed.wallet, plan, user };
    const updated = await client.coinWallet.updateMany({
      where: { userId, updatedAt: row.updatedAt },
      data: refreshed.wallet,
    });
    if (updated.count === 1) {
      await writeGrants(client, userId, refreshed.grants, refreshed.wallet);
      return { state: refreshed.wallet, plan, user };
    }
  }
  const row = await ensureWalletRow(client, userId);
  return { state: toState(row), plan, user };
}

/** Locks the wallet row until the transaction ends (SELECT … FOR UPDATE). */
export async function lockWallet(tx: Prisma.TransactionClient, userId: string) {
  await ensureWalletRow(tx, userId);
  await tx.$queryRaw`SELECT "id" FROM "CoinWallet" WHERE "userId" = ${userId} FOR UPDATE`;
}

async function recentTransactions(client: Client, userId: string) {
  const rows = await client.coinTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, action: true, coins: true, createdAt: true },
  });
  return rows.map((r) => ({ id: r.id, action: r.action, coins: r.coins, createdAt: r.createdAt.toISOString() }));
}

function summaryOf(loaded: LoadedWallet, transactions: WalletSummary["transactions"]): WalletSummary {
  return summariseWallet(loaded.state, loaded.plan, {
    emailVerified: loaded.user.emailVerified,
    transactions,
    now: new Date(),
  });
}

export async function getWalletSummary(userId: string, client: Client = db): Promise<WalletSummary> {
  const loaded = await getWallet(userId, client);
  return summaryOf(loaded, await recentTransactions(client, userId));
}
/** Full documents in these states no longer hold coins. */
export const FULL_DOCUMENT_TERMINAL = ["complete", "failed", "cancelled"];

/** Coins still held by the user's full documents in progress (reserved minus already charged). */
export async function fullDocumentHolds(client: Client, userId: string, excludeId?: string): Promise<number> {
  const rows = await client.fullDocument.findMany({
    where: { userId, status: { notIn: FULL_DOCUMENT_TERMINAL }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { coinsReserved: true, coinsCharged: true },
  });
  return rows.reduce((sum, r) => sum + Math.max(0, r.coinsReserved - r.coinsCharged), 0);
}

/**
 * Coins held by outputs still being drafted (daily cap and pool), coins held by full documents (pool
 * only), and whether one of the outputs is a document. A full document's segment generations hold
 * nothing themselves: their document holds the coins.
 */
export async function reservations(client: Client, userId: string, opts: { excludeFullDocumentId?: string } = {}) {
  const [rows, reservedPool] = await Promise.all([
    client.generation.findMany({
      where: {
        userId,
        status: { in: IN_FLIGHT },
        coinCost: { not: null },
        createdAt: { gt: new Date(Date.now() - RESERVATION_MS) },
      },
      select: { coinCost: true, coinAction: true },
    }),
    fullDocumentHolds(client, userId, opts.excludeFullDocumentId),
  ]);
  const own = rows.filter((r) => !r.coinAction?.startsWith("full-"));
  return {
    reserved: own.reduce((sum, r) => sum + (r.coinCost ?? 0), 0),
    reservedPool,
    inFlightDocument: own.some((r) => isFreeOneDocumentAction(r.coinAction)),
  };
}

/** Actions under the Free plan's one-document rule (the short literature review or the background). */
export function isFreeOneDocumentAction(action: string | null | undefined): boolean {
  const kind = action ? DOCUMENT_ACTIONS[action as ActionId] : undefined;
  return Boolean(kind && FREE_ONE_DOCUMENT_KINDS.includes(kind));
}

export type CanPerformResult =
  | { ok: true; cost: number; wallet: WalletSummary }
  | { ok: false; reason: ReasonCode; message: string; cost: number; wallet: WalletSummary };

/**
 * Whether the user may start `action` now: email verified, plan active, feature in plan, and enough
 * coins on every layer after subtracting coins held by outputs still being drafted.
 */
export async function canPerform(
  userId: string,
  action: ActionId,
  opts: { coins?: number; client?: Client } = {},
): Promise<CanPerformResult> {
  const client = opts.client ?? db;
  const loaded = await getWallet(userId, client);
  const [cost, held, transactions] = await Promise.all([
    opts.coins ?? getActionCost(action),
    reservations(client, userId),
    recentTransactions(client, userId),
  ]);
  const decision = evaluateAction({ action, cost, plan: loaded.plan, wallet: loaded.state, user: loaded.user, ...held });
  const wallet = summaryOf(loaded, transactions);
  if (decision.ok) return { ok: true, cost, wallet };
  return { ok: false, reason: decision.reason, message: reasonMessage(decision.reason, loaded.plan.id), cost, wallet };
}

/**
 * Checks and reserves in one locked transaction, then runs `create` (e.g. inserting a Generation that
 * records the reserved coins). Two concurrent requests on a low balance: the second sees the first
 * reservation and fails cleanly. Throws `GateError` when blocked.
 */
export async function reserveAction<T>(
  userId: string,
  action: ActionId,
  create: (tx: Prisma.TransactionClient, cost: number) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    const check = await canPerform(userId, action, { client: tx });
    if (!check.ok) throw new GateError(check.reason, check.message, check.wallet);
    return create(tx, check.cost);
  }, TX_OPTIONS);
}

export type ChargeOptions = {
  generationId?: string;
  usageEventId?: string;
  projectFileId?: string;
  apiCostUsd?: number | null;
  /** Overrides the configured cost (e.g. the amount reserved when the output started). */
  coins?: number;
  note?: string;
};

/**
 * Deducts the coins for a successful action in one locked transaction: daily cap and monthly pool
 * together (paid) or the free balance, never below minus the action's cost. Writes a CoinTransaction
 * and, for a free-plan document, records which document type was used. Idempotent per generation.
 */
export async function chargeAction(userId: string, action: ActionId, options: ChargeOptions = {}): Promise<WalletSummary> {
  const cost = Math.max(0, options.coins ?? (await getActionCost(action)));
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    if (options.generationId) {
      const already = await tx.coinTransaction.findFirst({
        where: { userId, generationId: options.generationId, coins: { lt: 0 } },
        select: { id: true },
      });
      if (already) return getWalletSummary(userId, tx);
    }
    const loaded = await getWallet(userId, tx);
    const documentKind = DOCUMENT_ACTIONS[action];
    if (documentKind && isFreeOneDocumentAction(action) && !isPaidPlan(loaded.plan) && !loaded.user.freeDocumentType) {
      await tx.user.update({ where: { id: userId }, data: { freeDocumentType: documentKind } });
    }
    if (cost > 0) {
      const next = applyCharge(loaded.state, loaded.plan, cost);
      await tx.coinWallet.update({ where: { userId }, data: next });
      await tx.coinTransaction.create({
        data: {
          userId,
          action,
          coins: -cost,
          balanceAfter: balances(next),
          generationId: options.generationId,
          usageEventId: options.usageEventId,
          projectFileId: options.projectFileId,
          apiCostUsd: options.apiCostUsd != null ? new Prisma.Decimal(options.apiCostUsd.toFixed(6)) : undefined,
          note: options.note,
        },
      });
    }
    return getWalletSummary(userId, tx);
  }, TX_OPTIONS);
}

export type TopicCheck = { ok: true } | { ok: false; reason: "LIMIT_REACHED"; limit: number };

/** Topic limit: every project the user has (hidden ones included) counts until deleted. */
export async function canCreateTopic(userId: string): Promise<TopicCheck> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { plan: true } });
  const plan = await getPlanConfig(user.plan);
  if (plan.topicLimit == null) return { ok: true };
  const count = await db.project.count({ where: { userId } });
  return checkTopicLimit(plan, count) ? { ok: false, reason: "LIMIT_REACHED", limit: plan.topicLimit } : { ok: true };
}

/** Export permission (coins are 0 by default, but the plan must include the format). */
export async function canExport(userId: string, action: "export-pdf" | "export-docx" | "export-citations" = "export-pdf"): Promise<CanPerformResult> {
  return canPerform(userId, action);
}

/** Cost and blocked state for several actions at once, for previews such as the next-step bar. */
export async function previewActions(userId: string, actions: ActionId[]): Promise<Record<string, ActionPrice>> {
  const loaded = await getWallet(userId);
  const held = await reservations(db, userId);
  const entries = await Promise.all(
    actions.map(async (action) => {
      const cost = await getActionCost(action);
      const decision = evaluateAction({ action, cost, plan: loaded.plan, wallet: loaded.state, user: loaded.user, ...held });
      const price: ActionPrice = {
        coins: cost,
        blocked: decision.ok ? null : { reason: decision.reason, message: reasonMessage(decision.reason, loaded.plan.id) },
      };
      return [action, price] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Development only: restores the plan's starting coins (and the free document) for testing. */
export async function resetWalletForDev(userId: string) {
  if (process.env.NODE_ENV === "production") throw new Error("Not available in production");
  await db.$transaction([
    db.coinWallet.updateMany({
      where: { userId },
      data: { plan: "", freeBalance: 0, freeGranted: false, dailyBalance: 0, monthBalance: 0, spentToday: 0, spentMonth: 0, spentTotal: 0, lastWeeklyTopUpAt: null },
    }),
    db.user.update({ where: { id: userId }, data: { freeDocumentType: null } }),
  ]);
  return getWalletSummary(userId);
}
