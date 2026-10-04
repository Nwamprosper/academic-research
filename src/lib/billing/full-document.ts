import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { COINS_COPY, reasonMessage } from "@/lib/copy/coins";
import { db } from "@/lib/db";
import { getActionCost } from "./config";
import { GateError } from "./errors";
import { fullDocumentActionFor, type FullDocumentAction } from "./full-document-pricing";
import { balances, FULL_DOCUMENT_TERMINAL, getWallet, getWalletSummary, lockWallet, reservations } from "./gate";
import { applyPoolCharge, evaluateAction } from "./logic";
import type { ReasonCode, WalletSummary } from "./types";

/**
 * Coins for full documents. One price is held up front (`FullDocument.coinsReserved`) and may exceed the
 * daily cap, but must fit in the monthly pool (or the free balance) after everything else already held.
 * Each segment's share is charged only when it succeeds, outside the daily cap, and whatever is unused is
 * released on cancel, failure or completion. Held coins count against the pool for every other action
 * (see `reservations` in gate.ts) until released.
 *
 * Segment generations must not hold coins themselves (`Generation.coinCost` null, `coinAction` the
 * document's key): the document holds them.
 */

export {
  FULL_DOCUMENT_ACTIONS,
  HIGHER_DEGREE_ACTIONS,
  fullDocumentActionFor,
  isFullDocumentAction,
  segmentShares,
  type FullDocumentAction,
  type ShareSegment,
} from "./full-document-pricing";

type Client = typeof db | Prisma.TransactionClient;

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export type FullDocumentReason = ReasonCode | "NOT_OFFERED";

export type FullDocumentCheck =
  | { ok: true; action: FullDocumentAction; price: number; reason: null; wallet: WalletSummary }
  | { ok: false; action: FullDocumentAction | null; price: number; reason: FullDocumentReason; message: string; wallet: WalletSummary | null };

/** The document does not exist for this user, or is already finished. */
export class FullDocumentBillingError extends Error {
  constructor(readonly code: "NOT_FOUND" | "FINISHED") {
    super(code === "NOT_FOUND" ? "Full document not found" : "Full document already finished");
    this.name = "FullDocumentBillingError";
  }
}

/** Same rules as `canPerform`, except that the daily cap is ignored and only the pool (or free balance) must cover the price. */
async function evaluateFullDocument(
  client: Client,
  userId: string,
  action: FullDocumentAction,
  excludeFullDocumentId?: string,
  cost?: number,
): Promise<FullDocumentCheck> {
  const loaded = await getWallet(userId, client);
  const [price, held] = await Promise.all([cost ?? getActionCost(action), reservations(client, userId, { excludeFullDocumentId })]);
  const decision = evaluateAction({ action, cost: price, plan: loaded.plan, wallet: loaded.state, user: loaded.user, ...held, ignoreDailyCap: true });
  const wallet = await getWalletSummary(userId, client);
  if (decision.ok) return { ok: true, action, price, reason: null, wallet };
  return { ok: false, action, price, reason: decision.reason, message: reasonMessage(decision.reason, loaded.plan.id), wallet };
}

/**
 * Whether the user may start a full document of this work type now: offered for the type, email verified,
 * plan active and including the document kind (Free: none; Student: not dissertation or thesis, which
 * return NEED_UPGRADE; Pro: all), and the monthly pool (or free balance), less coins already held, covers
 * the whole price. The daily cap is not checked.
 */
export async function canStartFullDocument(userId: string, workType: string | null | undefined): Promise<FullDocumentCheck> {
  const action = fullDocumentActionFor(workType);
  if (!action) return { ok: false, action: null, price: 0, reason: "NOT_OFFERED", message: COINS_COPY.fullDocumentNotOffered, wallet: null };
  return evaluateFullDocument(db, userId, action);
}

export type ReserveResult = { price: number; wallet: WalletSummary };

/**
 * Holds the price on an existing FullDocument (status not finished) in one locked transaction: the same
 * checks as `canStartFullDocument`, then `coinsReserved` and `coinAction` are written. Idempotent: a
 * document that already holds coins is returned as it is. Throws `GateError` when blocked and
 * `FullDocumentBillingError` when the document is missing or finished.
 */
export async function reserveFullDocument(userId: string, documentId: string, action: FullDocumentAction): Promise<ReserveResult> {
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    const doc = await tx.fullDocument.findFirst({ where: { id: documentId, userId }, select: { status: true, coinsReserved: true } });
    if (!doc) throw new FullDocumentBillingError("NOT_FOUND");
    if (FULL_DOCUMENT_TERMINAL.includes(doc.status)) throw new FullDocumentBillingError("FINISHED");
    if (doc.coinsReserved > 0) return { price: doc.coinsReserved, wallet: await getWalletSummary(userId, tx) };
    const check = await evaluateFullDocument(tx, userId, action, documentId);
    if (!check.ok) throw new GateError(check.reason as ReasonCode, check.message, check.wallet);
    await tx.fullDocument.update({ where: { id: documentId }, data: { coinsReserved: check.price, coinAction: action } });
    return { price: check.price, wallet: check.wallet };
  }, TX_OPTIONS);
}

/** CoinTransaction.note of a segment charge (also its idempotency key). */
export const segmentChargeNote = (documentId: string, segmentId: string) => `full-document:${documentId}:segment:${segmentId}`;

export type SegmentChargeResult = { charged: number; alreadyCharged: boolean; wallet: WalletSummary };

/**
 * Charges one segment's share after it succeeded, in one locked transaction: from the monthly pool (or
 * free balance) only, never the daily cap, with the usual bounded negative so a segment is never cut off.
 * The amount is capped at what the document still holds, so a document never costs more than its price.
 * Writes a CoinTransaction (action = the document's key, linked to the segment's generation, note =
 * `segmentChargeNote`), sets `DocumentSegment.coins` and adds to `FullDocument.coinsCharged`. Idempotent
 * per segment.
 */
export async function chargeSegment(
  userId: string,
  documentId: string,
  segmentId: string,
  coins: number,
  options: { apiCostUsd?: number | null; usageEventId?: string } = {},
): Promise<SegmentChargeResult> {
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    const doc = await tx.fullDocument.findFirst({
      where: { id: documentId, userId },
      select: { coinAction: true, coinsReserved: true, coinsCharged: true },
    });
    if (!doc) throw new FullDocumentBillingError("NOT_FOUND");
    const segment = await tx.documentSegment.findFirst({ where: { id: segmentId, documentId }, select: { id: true, generationId: true } });
    if (!segment) throw new FullDocumentBillingError("NOT_FOUND");
    const note = segmentChargeNote(documentId, segmentId);
    const already = await tx.coinTransaction.findFirst({ where: { userId, note, coins: { lt: 0 } }, select: { id: true } });
    if (already) return { charged: 0, alreadyCharged: true, wallet: await getWalletSummary(userId, tx) };

    const amount = Math.min(Math.max(0, Math.round(coins)), Math.max(0, doc.coinsReserved - doc.coinsCharged));
    if (amount > 0) {
      const loaded = await getWallet(userId, tx);
      const next = applyPoolCharge(loaded.state, loaded.plan, amount);
      await tx.coinWallet.update({ where: { userId }, data: next });
      await tx.coinTransaction.create({
        data: {
          userId,
          action: doc.coinAction,
          coins: -amount,
          balanceAfter: balances(next),
          generationId: segment.generationId ?? undefined,
          usageEventId: options.usageEventId,
          apiCostUsd: options.apiCostUsd != null ? new Prisma.Decimal(options.apiCostUsd.toFixed(6)) : undefined,
          note,
        },
      });
      await tx.fullDocument.update({ where: { id: documentId }, data: { coinsCharged: { increment: amount } } });
    }
    await tx.documentSegment.update({ where: { id: segment.id }, data: { coins: amount } });
    return { charged: amount, alreadyCharged: false, wallet: await getWalletSummary(userId, tx) };
  }, TX_OPTIONS);
}

/**
 * "Try again" on a failed document: holds what is still owed of its original price (`price - coinsCharged`)
 * again, with the same checks as starting, and moves the document back to running, in one locked
 * transaction. Throws `GateError` when the wallet no longer covers it and `FullDocumentBillingError` when
 * the document is missing or not failed.
 */
export async function reholdFullDocument(userId: string, documentId: string, price: number): Promise<ReserveResult> {
  return db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    const doc = await tx.fullDocument.findFirst({ where: { id: documentId, userId }, select: { status: true, coinAction: true, coinsCharged: true } });
    if (!doc) throw new FullDocumentBillingError("NOT_FOUND");
    if (doc.status !== "failed") throw new FullDocumentBillingError("FINISHED");
    const action = doc.coinAction as FullDocumentAction;
    const remaining = Math.max(0, Math.round(price) - doc.coinsCharged);
    const check = await evaluateFullDocument(tx, userId, action, documentId, remaining);
    if (!check.ok) throw new GateError(check.reason as ReasonCode, check.message, check.wallet);
    await tx.fullDocument.update({ where: { id: documentId }, data: { coinsReserved: doc.coinsCharged + remaining, status: "running", error: null } });
    return { price: remaining, wallet: check.wallet };
  }, TX_OPTIONS);
}

export type ReleaseResult = { released: number };

/**
 * Releases whatever the document still holds (on cancel, failure, or completion with a rounding
 * remainder): `coinsReserved` drops to `coinsCharged`. No coins move, so nothing is written to the
 * wallet. Safe to call more than once.
 */
export async function releaseFullDocument(documentId: string): Promise<ReleaseResult> {
  const doc = await db.fullDocument.findUnique({ where: { id: documentId }, select: { userId: true } });
  if (!doc) throw new FullDocumentBillingError("NOT_FOUND");
  return db.$transaction(async (tx) => {
    await lockWallet(tx, doc.userId);
    const row = await tx.fullDocument.findUniqueOrThrow({ where: { id: documentId }, select: { coinsReserved: true, coinsCharged: true } });
    const released = Math.max(0, row.coinsReserved - row.coinsCharged);
    if (released > 0) await tx.fullDocument.update({ where: { id: documentId }, data: { coinsReserved: row.coinsCharged } });
    return { released };
  }, TX_OPTIONS);
}
