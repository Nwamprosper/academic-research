import "server-only";
import { randomInt } from "node:crypto";
import type { Order, Prisma } from "@/generated/prisma/client";
import { getPricing } from "@/lib/billing/config";
import { referralCommission } from "@/lib/billing/quote";
import { db } from "@/lib/db";

type Client = typeof db | Prisma.TransactionClient;
const DAY_MS = 24 * 60 * 60 * 1000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normaliseReferralCode(input: string | null | undefined): string | null {
  const code = input?.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code && code.length >= 4 && code.length <= 16 ? code : null;
}

/** The user's referral code, created on first use. */
export async function ensureReferralCode(userId: string): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
  if (user.referralCode) return user.referralCode;
  for (let i = 0; i < 6; i++) {
    let code = "";
    for (let j = 0; j < 7; j++) code += ALPHABET[randomInt(ALPHABET.length)];
    try {
      const claimed = await db.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } });
      if (claimed.count) return code;
      return (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } })).referralCode!;
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") throw error;
    }
  }
  throw new Error("Referral code collision");
}

export type ReferralVoid = "self" | "same_phone" | "same_device" | "same_card";

/**
 * Links a new or existing user to a referrer by code (sign-up link or checkout field). Only once, never to
 * themselves, and never when the two accounts share a phone or a device.
 */
export async function attachReferral(referredId: string, rawCode: string | null | undefined, ctx: { deviceId?: string | null } = {}, client: Client = db): Promise<boolean> {
  const code = normaliseReferralCode(rawCode);
  if (!code) return false;
  const [referrer, referred, existing] = await Promise.all([
    client.user.findUnique({ where: { referralCode: code }, select: { id: true, phone: true } }),
    client.user.findUnique({ where: { id: referredId }, select: { phone: true } }),
    client.referral.findUnique({ where: { referredId }, select: { id: true } }),
  ]);
  if (!referrer || !referred || existing || referrer.id === referredId) return false;
  if (referrer.phone && referred.phone && referrer.phone === referred.phone) return false;
  if (ctx.deviceId) {
    const shared = await client.userDevice.findFirst({ where: { userId: referrer.id, browserId: ctx.deviceId }, select: { id: true } });
    if (shared) return false;
  }
  try {
    await client.referral.create({ data: { referrerId: referrer.id, referredId } });
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return false;
    throw error;
  }
}

/** Why a referred purchase earns nothing: shared phone, device or card between the two accounts. */
async function selfReferral(tx: Prisma.TransactionClient, referrerId: string, referredId: string, orderId: string): Promise<ReferralVoid | null> {
  const [a, b] = await Promise.all([
    tx.user.findUnique({ where: { id: referrerId }, select: { phone: true } }),
    tx.user.findUnique({ where: { id: referredId }, select: { phone: true } }),
  ]);
  if (a?.phone && b?.phone && a.phone === b.phone) return "same_phone";
  const [referrerDevices, referredDevices] = await Promise.all([
    tx.userDevice.findMany({ where: { userId: referrerId, browserId: { not: null } }, select: { browserId: true } }),
    tx.userDevice.findMany({ where: { userId: referredId, browserId: { not: null } }, select: { browserId: true } }),
  ]);
  const browsers = new Set(referrerDevices.map((d) => d.browserId));
  if (referredDevices.some((d) => browsers.has(d.browserId))) return "same_device";
  const payment = await tx.payment.findFirst({ where: { orderId, status: "success" }, select: { payerFingerprint: true } });
  if (payment?.payerFingerprint) {
    const shared = await tx.payment.findFirst({ where: { userId: referrerId, payerFingerprint: payment.payerFingerprint }, select: { id: true } });
    if (shared) return "same_card";
  }
  return null;
}

/**
 * An individual package was paid (inside fulfilment): the referrer's commission is recorded and becomes
 * creditable after the refund window. Group seats and top-ups earn nothing. One commission per referral.
 */
export async function recordReferralPurchase(tx: Prisma.TransactionClient, order: Order) {
  if (!order.userId) return;
  if (order.referralCode) await attachReferral(order.userId, order.referralCode, {}, tx);
  const referral = await tx.referral.findUnique({ where: { referredId: order.userId } });
  if (!referral || referral.status !== "signed_up") return;
  const pricing = await getPricing();
  const reason = await selfReferral(tx, referral.referrerId, order.userId, order.id);
  if (reason) {
    await tx.referral.update({ where: { id: referral.id }, data: { status: "void", voidReason: reason, orderId: order.id } });
    return;
  }
  await tx.referral.update({
    where: { id: referral.id },
    data: {
      status: "pending",
      orderId: order.id,
      commissionKobo: referralCommission(order, pricing),
      creditableAt: new Date(Date.now() + pricing.refundWindowDays * DAY_MS),
    },
  });
}

/** Nightly: commissions past the refund window are credited (refunded orders void them instead). */
export async function creditDueReferrals(now = new Date()): Promise<number> {
  const due = await db.referral.findMany({ where: { status: "pending", creditableAt: { lte: now } } });
  let credited = 0;
  for (const referral of due) {
    await db.$transaction(async (tx) => {
      const order = referral.orderId ? await tx.order.findUnique({ where: { id: referral.orderId }, select: { status: true } }) : null;
      if (!order || order.status === "refunded") {
        await tx.referral.updateMany({ where: { id: referral.id, status: "pending" }, data: { status: "void", voidReason: "refunded" } });
        return;
      }
      const moved = await tx.referral.updateMany({ where: { id: referral.id, status: "pending" }, data: { status: "credited", creditedAt: now } });
      if (!moved.count || referral.commissionKobo <= 0) return;
      await tx.walletCredit.create({ data: { userId: referral.referrerId, amountKobo: referral.commissionKobo, reason: "referral", referenceId: referral.id } });
      credited++;
    });
  }
  return credited;
}

/** Naira wallet credit available (kobo). */
export async function walletCreditBalance(userId: string, client: Client = db): Promise<number> {
  const sum = await client.walletCredit.aggregate({ where: { userId }, _sum: { amountKobo: true } });
  return Math.max(0, sum._sum.amountKobo ?? 0);
}

/** The Wallet page: code, statistics and credit history. */
export async function referralSummary(userId: string) {
  const [code, referrals, credits, balance] = await Promise.all([
    ensureReferralCode(userId),
    db.referral.findMany({ where: { referrerId: userId }, select: { status: true, commissionKobo: true } }),
    db.walletCredit.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, amountKobo: true, reason: true, createdAt: true } }),
    walletCreditBalance(userId),
  ]);
  const by = (s: string) => referrals.filter((r) => r.status === s);
  return {
    code,
    signedUp: referrals.length,
    paid: referrals.filter((r) => r.status === "pending" || r.status === "credited").length,
    pendingKobo: by("pending").reduce((a, r) => a + r.commissionKobo, 0),
    creditedKobo: by("credited").reduce((a, r) => a + r.commissionKobo, 0),
    balanceKobo: balance,
    credits: credits.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
  };
}
