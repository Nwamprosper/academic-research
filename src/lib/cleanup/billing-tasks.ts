import "server-only";
import { getPricing } from "@/lib/billing/config";
import { failOrder } from "@/lib/billing/fulfil";
import { applyFlutterwaveTransaction } from "@/lib/billing/flutterwave/apply";
import { flutterwaveConfigured, verifyByReference } from "@/lib/billing/flutterwave/client";
import { formatResetDate } from "@/lib/billing/format";
import { expireBalance, lockWallet } from "@/lib/billing/gate";
import { ABANDON_AFTER_MS, expiryDate, expiryWarningDue, RECONCILE_AFTER_MS } from "@/lib/billing/payment-state";
import { applyPaystackTransaction } from "@/lib/billing/paystack/apply";
import { paystackConfigured, verifyTransaction } from "@/lib/billing/paystack/client";
import { db } from "@/lib/db";
import { emailConfigured, sendCoinExpiryEmail } from "@/lib/email";
import { expireGroups } from "@/lib/groups/service";
import { creditDueReferrals } from "@/lib/referrals/service";

const BATCH = 100;

function log(event: string, detail: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ event: `cleanup.${event}`, ...detail }));
}

/**
 * Pending payments older than 15 minutes are verified with their processor and settled (a missed
 * webhook still delivers the coins). Ones still pending after 3 days are given up as abandoned.
 */
export async function reconcilePayments(now = new Date()): Promise<{ checked: number; settled: number; abandoned: number }> {
  const pending = await db.payment.findMany({
    where: { status: "pending", createdAt: { lte: new Date(now.getTime() - RECONCILE_AFTER_MS) } },
    orderBy: { createdAt: "asc" },
    take: BATCH,
  });
  let settled = 0;
  let abandoned = 0;
  for (const payment of pending) {
    try {
      let status: string | undefined;
      if (payment.processor === "paystack" && paystackConfigured()) {
        status = (await applyPaystackTransaction(await verifyTransaction(payment.reference))).status;
      } else if (payment.processor === "flutterwave" && flutterwaveConfigured()) {
        status = (await applyFlutterwaveTransaction(await verifyByReference(payment.reference))).status;
      }
      if (status === "applied") settled++;
      if (status && status !== "pending") continue;
    } catch {
      // Not found at the processor (checkout never opened) or a transient error: handled by age below.
    }
    if (now.getTime() - payment.createdAt.getTime() > ABANDON_AFTER_MS) {
      const moved = await db.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: "abandoned" } });
      if (moved.count && payment.orderId) await failOrder(payment.orderId);
      abandoned += moved.count;
    }
  }
  return { checked: pending.length, settled, abandoned };
}

/**
 * Coins expire after the inactivity limit (no spend or purchase): a ledger row with reason "expiry". A
 * warning email goes 30 days before.
 */
export async function expireInactiveCoins(now = new Date()): Promise<{ expired: number; warned: number }> {
  const { inactivityMonths } = await getPricing();
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - inactivityMonths);
  const warnFrom = new Date(cutoff.getTime() + 29 * 24 * 60 * 60 * 1000);
  const warnTo = new Date(cutoff.getTime() + 30 * 24 * 60 * 60 * 1000);

  const expiring = await db.user.findMany({
    where: { lastActiveAt: { lte: cutoff }, wallet: { balance: { gt: 0 } } },
    select: { id: true },
    take: BATCH,
  });
  let expired = 0;
  for (const user of expiring) {
    const coins = await db.$transaction(async (tx) => {
      await lockWallet(tx, user.id);
      return expireBalance(tx, user.id);
    });
    if (coins > 0) {
      expired++;
      log("coins_expired", { userId: user.id, coins });
    }
  }

  let warned = 0;
  if (emailConfigured()) {
    const soon = await db.user.findMany({
      where: { lastActiveAt: { gt: warnFrom, lte: warnTo }, email: { not: null }, wallet: { balance: { gt: 0 } } },
      select: { id: true, email: true, lastActiveAt: true, wallet: { select: { balance: true } } },
      take: BATCH,
    });
    const appUrl = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
    for (const user of soon) {
      if (!user.email || !user.lastActiveAt || !expiryWarningDue(user.lastActiveAt, inactivityMonths, now)) continue;
      try {
        await sendCoinExpiryEmail(user.email, user.wallet?.balance ?? 0, formatResetDate(expiryDate(user.lastActiveAt, inactivityMonths).toISOString()), appUrl);
        warned++;
      } catch (error) {
        console.error(JSON.stringify({ event: "cleanup.expiry_email_failed", userId: user.id, error: error instanceof Error ? error.name : "UnknownError" }));
      }
    }
  }
  return { expired, warned };
}

/** Group windows that ended: closed (enough members) or expired (too few; members may convert or ask for a refund). */
export async function closeGroups(now = new Date()): Promise<{ groups: number }> {
  return { groups: await expireGroups(now) };
}

/** Referral commissions past the refund window become wallet credit. */
export async function creditReferrals(now = new Date()): Promise<{ credited: number }> {
  return { credited: await creditDueReferrals(now) };
}

/** The cached wallet must equal the sum of its ledger rows; mismatches are logged for review. */
export async function checkLedger(): Promise<{ mismatched: number }> {
  const rows = await db.$queryRaw<{ userId: string; ledger: bigint; cached: number }[]>`
    SELECT w."userId", COALESCE(SUM(l."coins"), 0) AS ledger, (w."balance" + w."monthBalance") AS cached
    FROM "CoinWallet" w LEFT JOIN "CoinLedger" l ON l."userId" = w."userId"
    GROUP BY w."userId", w."balance", w."monthBalance"
    HAVING COALESCE(SUM(l."coins"), 0) <> (w."balance" + w."monthBalance")
    LIMIT 200`;
  for (const row of rows) log("ledger_mismatch", { userId: row.userId, ledger: Number(row.ledger), cached: Number(row.cached) });
  return { mismatched: rows.length };
}
