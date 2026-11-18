import "server-only";
import bcrypt from "bcryptjs";
import type { Prisma } from "@/generated/prisma/client";
import { sendVerificationLink } from "@/lib/auth/verification";
import { getPricing } from "@/lib/billing/config";
import { creditCoins, lockWallet } from "@/lib/billing/gate";
import { db } from "@/lib/db";
import { signOutEverywhere } from "@/lib/security/devices";
import { saltedHash } from "@/lib/security/hash";
import { deleteBlobs } from "@/lib/uploads/blob";
import { deleteProjectFile } from "@/lib/uploads/service";
import { recordAudit } from "./audit";

const TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 };
export const USERS_PAGE_SIZE = 25;

type Admin = { id: string; email: string | null };

export type UserFilter = "" | "paid" | "free" | "suspended" | "unverified" | "intl";

export async function listUsers({ q, filter, page }: { q: string; filter: UserFilter; page: number }) {
  const where: Prisma.UserWhereInput = {};
  if (q) {
    where.OR = [{ id: q }, { email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, { publicCode: q }];
  }
  if (filter === "paid" || filter === "free") where.plan = filter;
  if (filter === "suspended") where.suspendedAt = { not: null };
  if (filter === "unverified") where.emailVerified = null;
  if (filter === "intl") where.region = "INTL";
  const rows = await db.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * USERS_PAGE_SIZE,
    take: USERS_PAGE_SIZE + 1,
    select: {
      id: true,
      email: true,
      name: true,
      plan: true,
      region: true,
      emailVerified: true,
      suspendedAt: true,
      createdAt: true,
      lastSeenAt: true,
      wallet: { select: { balance: true, monthBalance: true, spentTotal: true } },
      _count: { select: { orders: { where: { status: "paid" } } } },
    },
  });
  return { rows: rows.slice(0, USERS_PAGE_SIZE), hasNext: rows.length > USERS_PAGE_SIZE };
}

export async function userDetail(id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      phoneVerifiedAt: true,
      plan: true,
      planStatus: true,
      planRenewsAt: true,
      region: true,
      emailVerified: true,
      reverifyRequiredAt: true,
      suspendedAt: true,
      suspendReason: true,
      publicCode: true,
      referralCode: true,
      createdAt: true,
      lastSeenAt: true,
      lastActiveAt: true,
      storageBytesUsed: true,
      wallet: true,
      accounts: { select: { provider: true } },
      devices: { where: { revokedAt: null }, select: { id: true, label: true, lastSeenAt: true }, orderBy: { lastSeenAt: "desc" } },
      orders: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, kind: true, status: true, totalMinor: true, currency: true, coins: true, createdAt: true } },
      coinLedger: { orderBy: { createdAt: "desc" }, take: 15, select: { id: true, action: true, reason: true, coins: true, note: true, createdAt: true } },
      groupSeats: { select: { id: true, seatId: true, status: true, groupId: true, group: { select: { code: true, status: true, flagged: true } } } },
      supportTickets: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, subject: true, status: true, createdAt: true } },
      referralsMade: { select: { id: true, status: true } },
      _count: { select: { projects: true, exports: true } },
    },
  });
  if (!user) return null;
  const credit = await db.walletCredit.aggregate({ where: { userId: id }, _sum: { amountKobo: true } });
  return { ...user, creditKobo: credit._sum.amountKobo ?? 0 };
}

export type GoodwillResult = { ok: true; coins: number } | { ok: false; error: "INVALID" | "LIMIT" | "NOT_FOUND" | "REASON" };

/** Goodwill coins (an "adjust" ledger row). Amounts over the configured limit need a second confirmation. */
export async function grantGoodwill(admin: Admin, userId: string, coins: number, reason: string, confirmedLarge: boolean): Promise<GoodwillResult> {
  if (!Number.isInteger(coins) || coins <= 0 || coins > 100_000) return { ok: false, error: "INVALID" };
  if (reason.length < 3) return { ok: false, error: "REASON" };
  const rules = await getPricing();
  if (coins > rules.goodwillLimitCoins && !confirmedLarge) return { ok: false, error: "LIMIT" };
  const exists = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!exists) return { ok: false, error: "NOT_FOUND" };
  await db.$transaction(async (tx) => {
    await lockWallet(tx, userId);
    const before = await tx.coinWallet.findUnique({ where: { userId }, select: { balance: true } });
    const next = await creditCoins(tx, userId, coins, { action: "adjust", reason: "adjust", note: `goodwill:${admin.id}:${reason.slice(0, 120)}` });
    await recordAudit(admin, { action: "user.goodwill", targetType: "user", targetId: userId, before: { balance: before?.balance ?? 0 }, after: { balance: next.balance, coins }, reason }, tx);
  }, TX_OPTIONS);
  return { ok: true, coins };
}

export const TEST_ACCOUNT_COINS = 1_000_000;
export const TEST_NAME_PREFIX = "Test: ";

export type TestAccountResult = { ok: true; email: string } | { ok: false; error: "TEST_INVALID" | "TEST_TAKEN" };

/**
 * A test account that can use everything without paying: email confirmed, paid tier with the largest package
 * (which never lapses) and a large coin balance. Created and audited by an admin; no payment record exists.
 */
export async function createTestAccount(admin: Admin, input: { email: string; name: string; password: string }): Promise<TestAccountResult> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim().slice(0, 60);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || input.password.length < 10) return { ok: false, error: "TEST_INVALID" };
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return { ok: false, error: "TEST_TAKEN" };
  const pkg = await db.packageConfig.findUnique({ where: { id: "project" }, select: { coins: true } });
  const passwordHash = await bcrypt.hash(input.password, 12);
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name: `${TEST_NAME_PREFIX}${name}`, email, passwordHash, emailVerified: new Date(), plan: "paid", region: "NG" },
      select: { id: true },
    });
    await tx.entitlement.create({ data: { userId: user.id, type: "package", packageId: "project", coinsGranted: pkg?.coins ?? 0, status: "active" } });
    await lockWallet(tx, user.id).catch(() => {});
    await creditCoins(tx, user.id, TEST_ACCOUNT_COINS, { action: "grant", reason: "grant", note: `test-account:${admin.id}` });
    await recordAudit(admin, { action: "user.test_account", targetType: "user", targetId: user.id, before: null, after: { email, coins: TEST_ACCOUNT_COINS }, reason: "Test account" }, tx);
  }, TX_OPTIONS);
  return { ok: true, email };
}

export async function suspendUser(admin: Admin, userId: string, reason: string): Promise<boolean> {
  if (userId === admin.id) return false;
  const user = await db.user.findUnique({ where: { id: userId }, select: { suspendedAt: true } });
  if (!user || user.suspendedAt) return false;
  await db.user.update({ where: { id: userId }, data: { suspendedAt: new Date(), suspendReason: reason.slice(0, 300) } });
  await signOutEverywhere(userId);
  await recordAudit(admin, { action: "user.suspend", targetType: "user", targetId: userId, before: { suspended: false }, after: { suspended: true }, reason });
  return true;
}

export async function restoreUser(admin: Admin, userId: string, reason: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { suspendedAt: true, suspendReason: true } });
  if (!user?.suspendedAt) return false;
  await db.user.update({ where: { id: userId }, data: { suspendedAt: null, suspendReason: null } });
  await recordAudit(admin, { action: "user.restore", targetType: "user", targetId: userId, before: { suspended: true, reason: user.suspendReason }, after: { suspended: false }, reason });
  return true;
}

export const ERASED_EMAIL_DOMAIN = "erased.invalid";

/**
 * Deletion request: uploads, exports and projects are deleted and personal details removed. Orders, payments,
 * the coin ledger, consent records and group seats (fraud checks) are kept, linked to the anonymised row.
 */
export async function eraseUser(admin: Admin, userId: string, reason: string): Promise<boolean> {
  if (userId === admin.id) return false;
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user || user.email?.endsWith(`@${ERASED_EMAIL_DOMAIN}`)) return false;

  const files = await db.projectFile.findMany({ where: { userId }, select: { id: true } });
  for (const file of files) await deleteProjectFile(userId, file.id);
  const exports = await db.export.findMany({ where: { userId, blobPath: { not: null } }, select: { blobPath: true } });
  if (exports.length && !(await deleteBlobs(exports.map((e) => e.blobPath), { job: "admin.erase" }))) return false;

  await db.$transaction(async (tx) => {
    await tx.export.deleteMany({ where: { userId } });
    await tx.project.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    await tx.userDevice.deleteMany({ where: { userId } });
    await tx.chatConversation.updateMany({ where: { userId }, data: { userId: null } });
    await tx.marketingConsent.create({ data: { userId, status: "withdrawn", source: "erasure", withdrawnAt: new Date() } });
    await tx.user.update({
      where: { id: userId },
      data: { name: "Deleted user", email: `erased-${userId}@${ERASED_EMAIL_DOMAIN}`, image: null, passwordHash: null, emailVerified: null, suspendedAt: new Date(), suspendReason: "Account deleted on request" },
    });
    await recordAudit(admin, { action: "user.erase", targetType: "user", targetId: userId, before: { files: files.length, exports: exports.length }, after: { erased: true }, reason }, tx);
  }, TX_OPTIONS);
  await signOutEverywhere(userId);
  return true;
}

export async function resetSessions(admin: Admin, userId: string, reason: string): Promise<void> {
  await signOutEverywhere(userId);
  await recordAudit(admin, { action: "user.reset_sessions", targetType: "user", targetId: userId, reason });
}

export async function resendVerification(admin: Admin, userId: string): Promise<boolean> {
  const result = await sendVerificationLink(userId);
  await recordAudit(admin, { action: "user.resend_verification", targetType: "user", targetId: userId, after: { ok: result.ok } });
  return result.ok;
}

export async function auditReveal(admin: Admin, targetType: string, targetId: string): Promise<string> {
  await recordAudit(admin, { action: "personal_data.reveal", targetType, targetId });
  return revealToken(admin.id, targetId);
}

/** Proof in the URL that the reveal went through the audited action (typing `reveal=1` shows nothing). */
export function revealToken(adminId: string, targetId: string): string {
  return saltedHash(`reveal:${adminId}:${targetId}`, 16);
}
