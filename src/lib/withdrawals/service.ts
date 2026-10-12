import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/admin/audit";
import { getPricing } from "@/lib/billing/config";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { WITHDRAW_COPY } from "@/lib/copy/withdrawals";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmail } from "@/lib/email";
import { isKnownBank } from "./banks";

type Client = Prisma.TransactionClient | typeof db;
type Admin = { id: string; email?: string | null };

export type WithdrawalStatus = "pending" | "approved" | "paid" | "rejected";
const OPEN: WithdrawalStatus[] = ["pending", "approved"];

export type RequestInput = { amountKobo: number; bankName: string; accountNumber: string; accountName: string; idempotencyKey: string };
export type RequestError = "AMOUNT" | "MINIMUM" | "INSUFFICIENT" | "BANK" | "ACCOUNT_NUMBER" | "ACCOUNT_NAME" | "OPEN_REQUEST" | "FAILED";
export type AdminError = "NOT_FOUND" | "BAD_STATE" | "REASON";

class WithdrawalError extends Error {
  constructor(readonly code: RequestError) {
    super(code);
  }
}

const naira = (kobo: number) => formatMoney(kobo, "NGN");

/** "5000" or "5000.50" in naira to whole kobo; null when it is not a plain amount. */
export function parseNairaToKobo(raw: string): number | null {
  const text = raw.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const kobo = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(kobo) && kobo > 0 ? kobo : null;
}

/**
 * Kobo the user can withdraw now: the wallet balance, capped (when the admin setting is on) at referral
 * commission not yet withdrawn. Goodwill and refund credit stay spendable on the platform only.
 */
export async function withdrawableKobo(userId: string, client: Client = db): Promise<number> {
  const [{ payoutReferralOnly }, rows] = await Promise.all([
    getPricing(),
    client.walletCredit.groupBy({ by: ["reason"], where: { userId }, _sum: { amountKobo: true } }),
  ]);
  const sum = (reasons: string[]) => rows.filter((r) => reasons.includes(r.reason)).reduce((a, r) => a + (r._sum.amountKobo ?? 0), 0);
  const balance = rows.reduce((a, r) => a + (r._sum.amountKobo ?? 0), 0);
  const referralNet = sum(["referral", "referral_reversal", "payout", "payout_return"]);
  return Math.max(0, payoutReferralOnly ? Math.min(balance, referralNet) : balance);
}

/** Best-effort email; failures are logged without any account detail and never undo the change. */
async function notify(userId: string, message: { subject: string; body: string }) {
  if (!emailConfigured()) return;
  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (user?.email) await sendPlainEmail(user.email, message.subject, message.body);
  } catch (error) {
    console.error(JSON.stringify({ event: "withdrawal.email_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }
}

function validate(input: RequestInput, minimumKobo: number): RequestError | null {
  if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0) return "AMOUNT";
  if (input.amountKobo < minimumKobo) return "MINIMUM";
  if (!isKnownBank(input.bankName)) return "BANK";
  if (!/^\d{10}$/.test(input.accountNumber)) return "ACCOUNT_NUMBER";
  const name = input.accountName.trim();
  if (name.length < 3 || name.length > 80) return "ACCOUNT_NAME";
  if (input.idempotencyKey.length < 8 || input.idempotencyKey.length > 64) return "FAILED";
  return null;
}

/**
 * Creates one request and reserves the amount (a negative ledger row) in the same transaction. A repeated key
 * returns the first request; a second open request is refused.
 */
export async function requestWithdrawal(
  userId: string,
  input: RequestInput,
): Promise<{ ok: true; id: string; created: boolean } | { ok: false; error: RequestError }> {
  const { payoutMinimumKobo } = await getPricing();
  const invalid = validate(input, payoutMinimumKobo);
  if (invalid) return { ok: false, error: invalid };

  const again = await db.withdrawal.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } }, select: { id: true } });
  if (again) return { ok: true, id: again.id, created: false };

  try {
    const id = await db.$transaction(async (tx) => {
      const open = await tx.withdrawal.findFirst({ where: { userId, status: { in: OPEN } }, select: { id: true } });
      if (open) throw new WithdrawalError("OPEN_REQUEST");
      if (input.amountKobo > (await withdrawableKobo(userId, tx))) throw new WithdrawalError("INSUFFICIENT");
      const row = await tx.withdrawal.create({
        data: {
          userId,
          amountKobo: input.amountKobo,
          bankName: input.bankName,
          accountNumber: input.accountNumber,
          accountLast4: input.accountNumber.slice(-4),
          accountName: input.accountName.trim(),
          idempotencyKey: input.idempotencyKey,
        },
        select: { id: true },
      });
      await tx.walletCredit.create({ data: { userId, amountKobo: -input.amountKobo, reason: "payout", referenceId: row.id } });
      return row.id;
    });
    await notify(userId, WITHDRAW_COPY.email.requested(naira(input.amountKobo)));
    return { ok: true, id, created: true };
  } catch (error) {
    if (error instanceof WithdrawalError) return { ok: false, error: error.code };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await db.withdrawal.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } }, select: { id: true } });
      return existing ? { ok: true, id: existing.id, created: false } : { ok: false, error: "OPEN_REQUEST" };
    }
    console.error(JSON.stringify({ event: "withdrawal.request_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return { ok: false, error: "FAILED" };
  }
}

type Row = { id: string; userId: string; amountKobo: number; status: string };

async function moveStatus(
  admin: Admin,
  id: string,
  from: WithdrawalStatus[],
  to: WithdrawalStatus,
  data: Prisma.WithdrawalUpdateManyMutationInput,
  options: { returnFunds?: boolean; reason?: string | null; action: string },
): Promise<{ ok: true; row: Row } | { ok: false; error: AdminError }> {
  return db.$transaction(async (tx) => {
    const row = await tx.withdrawal.findUnique({ where: { id }, select: { id: true, userId: true, amountKobo: true, status: true } });
    if (!row) return { ok: false as const, error: "NOT_FOUND" as const };
    const moved = await tx.withdrawal.updateMany({ where: { id, status: { in: from } }, data: { ...data, status: to, decidedBy: admin.id } });
    if (!moved.count) return { ok: false as const, error: "BAD_STATE" as const };
    if (options.returnFunds) await tx.walletCredit.create({ data: { userId: row.userId, amountKobo: row.amountKobo, reason: "payout_return", referenceId: row.id } });
    await recordAudit(
      admin,
      { action: options.action, targetType: "withdrawal", targetId: row.id, before: { status: row.status }, after: { status: to, amountKobo: row.amountKobo }, reason: options.reason },
      tx,
    );
    return { ok: true as const, row };
  });
}

export async function approveWithdrawal(admin: Admin, id: string) {
  const result = await moveStatus(admin, id, ["pending"], "approved", { approvedAt: new Date() }, { action: "withdrawal.approve" });
  if (result.ok) await notify(result.row.userId, WITHDRAW_COPY.email.approved(naira(result.row.amountKobo)));
  return result;
}

export async function rejectWithdrawal(admin: Admin, id: string, reason: string) {
  const text = reason.trim();
  if (text.length < 3) return { ok: false as const, error: "REASON" as const };
  const result = await moveStatus(admin, id, OPEN, "rejected", { rejectedAt: new Date(), rejectReason: text }, { returnFunds: true, reason: text, action: "withdrawal.reject" });
  if (result.ok) await notify(result.row.userId, WITHDRAW_COPY.email.rejected(naira(result.row.amountKobo), text));
  return result;
}

/** Records that an admin paid the money outside the app. Nothing here moves money. */
export async function markWithdrawalPaid(admin: Admin, id: string, reference: string | null) {
  const ref = reference?.trim().slice(0, 80) || null;
  const now = new Date();
  const result = await moveStatus(admin, id, OPEN, "paid", { paidAt: now, payoutReference: ref }, { reason: ref, action: "withdrawal.paid" });
  if (result.ok) await notify(result.row.userId, WITHDRAW_COPY.email.paid(naira(result.row.amountKobo), formatTransactionTime(now.toISOString()), ref));
  return result;
}

/** The full account number for the admin detail panel. Every view is written to the audit log in the same transaction. */
export async function revealWithdrawalAccount(admin: Admin, id: string) {
  return db.$transaction(async (tx) => {
    const row = await tx.withdrawal.findUnique({ where: { id }, select: { id: true, bankName: true, accountNumber: true, accountName: true } });
    if (!row) return null;
    await recordAudit(admin, { action: "withdrawal.view_account", targetType: "withdrawal", targetId: row.id }, tx);
    return row;
  });
}

export type UserWithdrawal = {
  id: string;
  amountKobo: number;
  status: WithdrawalStatus;
  bankName: string;
  accountLast4: string;
  requestedAt: string;
  paidAt: string | null;
  payoutReference: string | null;
  rejectReason: string | null;
};

/** The user's own requests, newest first. Never selects the full account number. */
export async function listUserWithdrawals(userId: string): Promise<UserWithdrawal[]> {
  const rows = await db.withdrawal.findMany({
    where: { userId },
    orderBy: { requestedAt: "desc" },
    take: 30,
    select: { id: true, amountKobo: true, status: true, bankName: true, accountLast4: true, requestedAt: true, paidAt: true, payoutReference: true, rejectReason: true },
  });
  // Fields are copied one by one so the account number can never ride along.
  return rows.map((r) => ({
    id: r.id,
    amountKobo: r.amountKobo,
    status: r.status as WithdrawalStatus,
    bankName: r.bankName,
    accountLast4: r.accountLast4,
    requestedAt: r.requestedAt.toISOString(),
    paidAt: r.paidAt?.toISOString() ?? null,
    payoutReference: r.payoutReference,
    rejectReason: r.rejectReason,
  }));
}
