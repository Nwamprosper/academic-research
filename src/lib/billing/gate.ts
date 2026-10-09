import "server-only";
import { Prisma, type CoinWallet } from "@/generated/prisma/client";
import { COINS_COPY, reasonMessage } from "@/lib/copy/coins";
import { db } from "@/lib/db";
import { isEnabled } from "@/lib/flags";
import { getActionCost, getPackage, getPlanConfig, getPricing } from "./config";
import { capBlocks, spendState } from "./spend-cap";
import { DOCUMENT_ACTIONS, FREE_ONE_DOCUMENT_KINDS, type ActionId } from "./defaults";
import { GateError } from "./errors";
import { takeRateHit } from "@/lib/security/rate-limit";
import {
  addCoins,
  applyCharge,
  endMonth,
  evaluateAction,
  isPaidPlan,
  refreshWallet,
  resetMonth,
  summariseWallet,
  totalCoins,
  type GateUser,
  type PlanLimits,
  type WalletState,
} from "./logic";
import type { ActionPrice, MainDeliverable, ReasonCode, WalletSummary } from "./types";

type Client = typeof db | Prisma.TransactionClient;

/** Outputs still being written hold their coins; after this long they count as interrupted. */
const RESERVATION_MS = 15 * 60 * 1000;
/** A full document "running" without progress for this long no longer blocks other work. */
const RUNNING_DOCUMENT_MS = 30 * 60 * 1000;
const IN_FLIGHT = ["pending", "streaming", "validating"];
const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };
/** Actions the finish-line reserve never blocks: the main deliverable's own steps and its follow-ups. */
const RESERVE_EXEMPT: ReadonlySet<string> = new Set(["brief", "read-image", "process-pdf", "process-file", "rewrite", "correction", "it-report-preview"]);

export { GateError };

type BillingUser = GateUser & { id: string; plan: string };

async function loadUser(client: Client, userId: string): Promise<BillingUser> {
  const user = await client.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, plan: true, planStatus: true, emailVerified: true, reverifyRequiredAt: true, freeDocumentType: true },
  });
  return {
    id: user.id,
    plan: user.plan,
    planStatus: user.planStatus,
    freeDocumentType: user.freeDocumentType,
    emailVerified: user.emailVerified !== null && user.reverifyRequiredAt === null,
  };
}

function toState(row: CoinWallet): WalletState {
  return {
    balance: row.balance,
    monthBalance: row.monthBalance,
    monthlyPool: row.monthlyPool,
    monthResetAt: row.monthResetAt,
    spentMonth: row.spentMonth,
    spentTotal: row.spentTotal,
    freeGranted: row.freeGranted,
    cycleCoins: row.cycleCoins,
    reminderLevel: row.reminderLevel,
  };
}

export function balances(state: Pick<WalletState, "balance" | "monthBalance">) {
  return { balance: state.balance, month: state.monthBalance };
}

async function ensureWalletRow(client: Client, userId: string): Promise<CoinWallet> {
  return client.coinWallet.upsert({ where: { userId }, create: { userId }, update: {} });
}

export type LedgerEntry = {
  action: string;
  reason: "spend" | "refund" | "purchase" | "topup" | "grant" | "reset" | "expiry" | "adjust";
  coins: number;
  entitlementId?: string;
  referenceId?: string;
  generationId?: string;
  projectFileId?: string;
  usageEventId?: string;
  apiCostUsd?: number | null;
  note?: string;
};

/** One ledger row; always written in the same transaction as the wallet change it records. */
export async function writeLedger(client: Client, userId: string, entry: LedgerEntry, state: WalletState) {
  await client.coinLedger.create({
    data: {
      userId,
      action: entry.action,
      reason: entry.reason,
      coins: entry.coins,
      balanceAfter: balances(state),
      entitlementId: entry.entitlementId,
      referenceId: entry.referenceId,
      generationId: entry.generationId,
      projectFileId: entry.projectFileId,
      usageEventId: entry.usageEventId,
      apiCostUsd: entry.apiCostUsd != null ? new Prisma.Decimal(entry.apiCostUsd.toFixed(6)) : undefined,
      note: entry.note,
    },
  });
}

export type LoadedWallet = { state: WalletState; plan: PlanLimits; user: BillingUser };

/**
 * The user's wallet, created on first use. The only lazy step is the free grant (once per account);
 * everything else changes through a ledger row. Conditional on the row being unchanged, so concurrent reads
 * never grant twice.
 */
export async function getWallet(userId: string, client: Client = db): Promise<LoadedWallet> {
  const user = await loadUser(client, userId);
  const [plan, free, freeTier] = await Promise.all([getPlanConfig(user.plan), getPlanConfig("free"), isEnabled("freeTier")]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await ensureWalletRow(client, userId);
    const refreshed = refreshWallet(toState(row), freeTier ? (free.freeWallet ?? 0) : 0);
    if (!refreshed.changed) return { state: refreshed.wallet, plan, user };
    const updated = await client.coinWallet.updateMany({ where: { userId, updatedAt: row.updatedAt }, data: refreshed.wallet });
    if (updated.count === 1) {
      for (const grant of refreshed.grants) await writeLedger(client, userId, grant, refreshed.wallet);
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
  const rows = await client.coinLedger.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, action: true, coins: true, createdAt: true },
  });
  return rows.map((r) => ({ id: r.id, action: r.action, coins: r.coins, createdAt: r.createdAt.toISOString() }));
}

/** Full documents in these states no longer hold coins. */
export const FULL_DOCUMENT_TERMINAL = ["complete", "failed", "cancelled"];

/**
 * The finish-line reserve: what the main deliverable of the user's packages still costs while it has not
 * been written (a finished, running or waiting document counts as written). Null without a package.
 */
export async function mainDeliverable(client: Client, userId: string): Promise<{ coins: number; actions: Set<string>; label: string } | null> {
  const owned = await client.entitlement.findMany({
    where: { userId, status: "active", type: { in: ["package", "group_seat"] } },
    select: { packageId: true },
  });
  if (!owned.length) return null;
  const packages = (await Promise.all([...new Set(owned.map((o) => o.packageId))].map(getPackage))).filter((p) => p != null);
  const actions = new Set(packages.flatMap((p) => p.mainActions));
  if (!actions.size) return null;
  const list = [...actions] as ActionId[];
  const [generations, documents] = await Promise.all([
    client.generation.findMany({
      where: { userId, coinAction: { in: list }, status: { in: ["complete", "flagged", ...IN_FLIGHT] } },
      select: { coinAction: true },
      distinct: ["coinAction"],
    }),
    client.fullDocument.findMany({
      where: { userId, coinAction: { in: list }, status: { not: "failed" } },
      select: { coinAction: true },
      distinct: ["coinAction"],
    }),
  ]);
  const done = new Set([...generations.map((g) => g.coinAction), ...documents.map((d) => d.coinAction)]);
  const open = list.filter((a) => !done.has(a));
  if (!open.length) return null;
  const costs = await Promise.all(open.map(getActionCost));
  const label = open.map((a) => COINS_COPY.actionLabels[a] ?? a).join(" and ");
  return { coins: costs.reduce((a, b) => a + b, 0), actions, label };
}

/** Another writing job running on the account (outputs being written or a full document running). */
async function accountBusy(client: Client, userId: string): Promise<boolean> {
  const now = Date.now();
  const [generation, document] = await Promise.all([
    client.generation.findFirst({
      where: { userId, status: { in: IN_FLIGHT }, coinCost: { gt: 0 }, createdAt: { gt: new Date(now - RESERVATION_MS) } },
      select: { id: true },
    }),
    client.fullDocument.findFirst({ where: { userId, status: "running", updatedAt: { gt: new Date(now - RUNNING_DOCUMENT_MS) } }, select: { id: true } }),
  ]);
  return Boolean(generation || document);
}

async function summaryOf(client: Client, loaded: LoadedWallet, main?: MainDeliverable | null): Promise<WalletSummary> {
  const [transactions, pricing, deliverable] = await Promise.all([
    recentTransactions(client, loaded.user.id),
    getPricing(),
    main !== undefined ? main : mainDeliverable(client, loaded.user.id).then((m) => (m ? { coins: m.coins, label: m.label } : null)),
  ]);
  return summariseWallet(loaded.state, loaded.plan, {
    emailVerified: loaded.user.emailVerified,
    transactions,
    thresholds: pricing.reminderThresholds,
    canTopUp: isPaidPlan(loaded.plan),
    mainDeliverable: deliverable,
  });
}

export async function getWalletSummary(userId: string, client: Client = db): Promise<WalletSummary> {
  return summaryOf(client, await getWallet(userId, client));
}

/** Coins still held by the user's full documents in progress (reserved minus already charged). */
export async function fullDocumentHolds(client: Client, userId: string, excludeId?: string): Promise<number> {
  const rows = await client.fullDocument.findMany({
    where: { userId, status: { notIn: FULL_DOCUMENT_TERMINAL }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { coinsReserved: true, coinsCharged: true },
  });
  return rows.reduce((sum, r) => sum + Math.max(0, r.coinsReserved - r.coinsCharged), 0);
}

/**
 * Coins held by outputs still being written, coins held by full documents, and whether one of the outputs is
 * a free-tier document. A full document's segment generations hold nothing themselves: the document holds the coins.
 */
export async function reservations(client: Client, userId: string, opts: { excludeFullDocumentId?: string } = {}) {
  const [rows, reservedPool] = await Promise.all([
    client.generation.findMany({
      where: { userId, status: { in: IN_FLIGHT }, coinCost: { not: null }, createdAt: { gt: new Date(Date.now() - RESERVATION_MS) } },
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

/** Actions under the Free tier's one-document rule (the short literature review or the background). */
export function isFreeOneDocumentAction(action: string | null | undefined): boolean {
  const kind = action ? DOCUMENT_ACTIONS[action as ActionId] : undefined;
  return Boolean(kind && FREE_ONE_DOCUMENT_KINDS.includes(kind));
}

/** Everything `evaluateAction` needs besides the wallet: holds, the one-at-a-time rule and the reserve. */
export async function gateContext(client: Client, userId: string, action: ActionId, opts: { excludeFullDocumentId?: string; skipBusy?: boolean } = {}) {
  const [held, busy, main] = await Promise.all([
    reservations(client, userId, { excludeFullDocumentId: opts.excludeFullDocumentId }),
    opts.skipBusy ? false : accountBusy(client, userId),
    mainDeliverable(client, userId),
  ]);
  const reserve = main && !main.actions.has(action) && !RESERVE_EXEMPT.has(action) ? main.coins : 0;
  return { ...held, busy, reserve, main: main ? { coins: main.coins, label: main.label } : null };
}

export type CanPerformResult =
  | { ok: true; cost: number; wallet: WalletSummary }
  | { ok: false; reason: ReasonCode; message: string; cost: number; wallet: WalletSummary };

/**
 * Whether the user may start `action` now: email verified, features, one writing job at a time, enough coins
 * after subtracting coins held by outputs still being written, and the finish-line reserve.
 */
export async function canPerform(userId: string, action: ActionId, opts: { coins?: number; client?: Client } = {}): Promise<CanPerformResult> {
  const client = opts.client ?? db;
  const loaded = await getWallet(userId, client);
  const [cost, context] = await Promise.all([opts.coins ?? getActionCost(action), gateContext(client, userId, action)]);
  const decision = evaluateAction({ action, cost, plan: loaded.plan, wallet: loaded.state, user: loaded.user, ...context });
  const wallet = await summaryOf(client, loaded, context.main);
  if (decision.ok && cost > 0 && capBlocks(await spendState(), isPaidPlan(loaded.plan))) {
    return { ok: false, reason: "PAUSED", message: reasonMessage("PAUSED"), cost, wallet };
  }
  if (decision.ok) return { ok: true, cost, wallet };
  return { ok: false, reason: decision.reason, message: reasonMessage(decision.reason, { paid: isPaidPlan(loaded.plan), main: context.main }), cost, wallet };
}

/** Every piece of writing counts towards the `writing` rate limit; over it, `GateError` "TOO_FAST". */
export async function assertWritingPace(userId: string): Promise<void> {
  if (!(await takeRateHit("writing", userId))) throw new GateError("TOO_FAST", reasonMessage("TOO_FAST", { paid: true }));
}

/**
 * Checks and reserves in one locked transaction, then runs `create` (e.g. inserting a Generation that
 * records the reserved coins). Two concurrent requests on a low balance: the second sees the first
 * reservation and fails cleanly. Throws `GateError` when blocked.
 */
export async function reserveAction<T>(userId: string, action: ActionId, create: (tx: Prisma.TransactionClient, cost: number) => Promise<T>): Promise<T> {
  await assertWritingPace(userId);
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
 * Deducts the coins for a successful action in one locked transaction (monthly pool first, then the balance,
 * never below minus the action's cost) and writes a ledger row; for a free-tier document, records which
 * document type was used. Idempotent per generation.
 */
export async function chargeAction(userId: string, action: ActionId, options: ChargeOptions = {}): Promise<WalletSummary> {
  const cost = Math.max(0, options.coins ?? (await getActionCost(action)));
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    if (options.generationId) {
      const already = await tx.coinLedger.findFirst({ where: { userId, generationId: options.generationId, coins: { lt: 0 } }, select: { id: true } });
      if (already) return getWalletSummary(userId, tx);
    }
    const loaded = await getWallet(userId, tx);
    const documentKind = DOCUMENT_ACTIONS[action];
    if (documentKind && isFreeOneDocumentAction(action) && !isPaidPlan(loaded.plan) && !loaded.user.freeDocumentType) {
      await tx.user.update({ where: { id: userId }, data: { freeDocumentType: documentKind } });
    }
    if (cost > 0) {
      const next = applyCharge(loaded.state, cost);
      await tx.coinWallet.update({ where: { userId }, data: next });
      await writeLedger(tx, userId, { ...options, action, reason: "spend", coins: -cost }, next);
      await tx.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });
    }
    return getWalletSummary(userId, tx);
  }, TX_OPTIONS);
}

/**
 * Gives coins back for a charged action whose output was lost (or an admin refund). Idempotent per note.
 */
export async function refundAction(userId: string, action: string, coins: number, options: { note: string; generationId?: string }): Promise<WalletSummary> {
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    const already = await tx.coinLedger.findFirst({ where: { userId, note: options.note, reason: "refund" }, select: { id: true } });
    if (already || coins <= 0) return getWalletSummary(userId, tx);
    const loaded = await getWallet(userId, tx);
    const next = addCoins(loaded.state, coins, { newCycle: false });
    await tx.coinWallet.update({ where: { userId }, data: next });
    await writeLedger(tx, userId, { action, reason: "refund", coins, note: options.note, generationId: options.generationId }, next);
    return getWalletSummary(userId, tx);
  }, TX_OPTIONS);
}

/** Adds purchased coins inside the fulfilment transaction (the wallet must already be locked). */
export async function creditCoins(
  tx: Prisma.TransactionClient,
  userId: string,
  coins: number,
  entry: { action: string; reason: "purchase" | "topup" | "grant" | "adjust"; entitlementId?: string; referenceId?: string; note?: string },
) {
  const loaded = await getWallet(userId, tx);
  const next = addCoins(loaded.state, coins);
  await tx.coinWallet.update({ where: { userId }, data: next });
  await writeLedger(tx, userId, { ...entry, coins }, next);
  await tx.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });
  return next;
}

/** Monthly plan renewal (wallet locked): the pool is refilled to `pool`, unused coins do not roll over. */
export async function resetMonthlyPool(tx: Prisma.TransactionClient, userId: string, pool: number, resetAt: Date, entry: { referenceId?: string; entitlementId?: string }) {
  const loaded = await getWallet(userId, tx);
  const next = resetMonth(loaded.state, pool, resetAt);
  await tx.coinWallet.update({ where: { userId }, data: next });
  await writeLedger(tx, userId, { action: "reset", reason: "reset", coins: next.monthBalance - Math.max(0, loaded.state.monthBalance), ...entry }, next);
  await tx.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });
  return next;
}

/** The monthly plan ended (wallet locked): its pool goes; the permanent balance stays. */
export async function endMonthlyPool(tx: Prisma.TransactionClient, userId: string) {
  const loaded = await getWallet(userId, tx);
  if (loaded.state.monthlyPool === 0 && loaded.state.monthBalance === 0) return loaded.state;
  const next = endMonth(loaded.state);
  await tx.coinWallet.update({ where: { userId }, data: next });
  if (loaded.state.monthBalance > 0) await writeLedger(tx, userId, { action: "expiry", reason: "expiry", coins: -loaded.state.monthBalance, note: "month" }, next);
  return next;
}

/** Inactivity expiry (wallet locked): the permanent balance goes to zero with a ledger row. */
export async function expireBalance(tx: Prisma.TransactionClient, userId: string) {
  const loaded = await getWallet(userId, tx);
  if (loaded.state.balance <= 0) return 0;
  const coins = loaded.state.balance;
  const next = { ...loaded.state, balance: 0, cycleCoins: totalCoins({ balance: 0, monthBalance: loaded.state.monthBalance }) };
  await tx.coinWallet.update({ where: { userId }, data: next });
  await writeLedger(tx, userId, { action: "expiry", reason: "expiry", coins: -coins, note: "inactivity" }, next);
  return coins;
}

/** The low-coin reminder was seen: it is not shown again this cycle. */
export async function acknowledgeReminder(userId: string, level: number): Promise<void> {
  await db.coinWallet.updateMany({ where: { userId, OR: [{ reminderLevel: null }, { reminderLevel: { gt: level } }] }, data: { reminderLevel: level } });
}

/** Export permission (coins are 0 by default, but the tier must include the format). */
export async function canExport(userId: string, action: "export-pdf" | "export-docx" | "export-citations" = "export-pdf"): Promise<CanPerformResult> {
  return canPerform(userId, action);
}

/** Cost and blocked state for several actions at once, for previews such as the next-step bar. */
export async function previewActions(userId: string, actions: ActionId[]): Promise<Record<string, ActionPrice>> {
  const loaded = await getWallet(userId);
  const entries = await Promise.all(
    actions.map(async (action) => {
      const [cost, context] = await Promise.all([getActionCost(action), gateContext(db, userId, action, { skipBusy: true })]);
      const decision = evaluateAction({ action, cost, plan: loaded.plan, wallet: loaded.state, user: loaded.user, ...context });
      const price: ActionPrice = {
        coins: cost,
        blocked: decision.ok ? null : { reason: decision.reason, message: reasonMessage(decision.reason, { paid: isPaidPlan(loaded.plan), main: context.main }) },
      };
      return [action, price] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Development only: restores the free coins (and the free document) for testing. */
export async function resetWalletForDev(userId: string) {
  if (process.env.NODE_ENV === "production") throw new Error("Not available in production");
  await db.$transaction([
    db.coinWallet.updateMany({ where: { userId }, data: { balance: 0, monthBalance: 0, freeGranted: false, spentMonth: 0, spentTotal: 0, cycleCoins: 0, reminderLevel: null } }),
    db.user.update({ where: { id: userId }, data: { freeDocumentType: null } }),
  ]);
  return getWalletSummary(userId);
}

/** Development only: adds coins with a ledger row. */
export async function addCoinsForDev(userId: string, coins: number) {
  if (process.env.NODE_ENV === "production") throw new Error("Not available in production");
  await db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    await creditCoins(tx, userId, coins, { action: "adjust", reason: "adjust", note: "dev" });
  }, TX_OPTIONS);
  return getWalletSummary(userId);
}
