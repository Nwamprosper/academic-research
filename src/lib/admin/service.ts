import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { clearBillingConfigCache } from "@/lib/billing/config";
import { ACTION_COST_DEFAULTS, PRICING_DEFAULTS, type PricingRules } from "@/lib/billing/defaults";
import { db } from "@/lib/db";

/** Groups held for review (shared devices, networks or cards), oldest first, with their seats' flags. */
export async function flaggedGroups() {
  const groups = await db.group.findMany({
    where: { flagged: true },
    orderBy: { createdAt: "asc" },
    take: 50,
    include: { seats: { select: { id: true, status: true, flags: true, phone: true, user: { select: { email: true } } }, orderBy: { createdAt: "asc" } } },
  });
  return groups.map((g) => ({
    id: g.id,
    code: g.code,
    packageId: g.packageId,
    status: g.status,
    paidCount: g.paidCount,
    flagReason: g.flagReason,
    createdAt: g.createdAt.toISOString(),
    expiresAt: g.expiresAt.toISOString(),
    seats: g.seats.map((s) => ({ id: s.id, status: s.status, flags: s.flags, email: s.user.email, phone: s.phone })),
  }));
}

/**
 * Approve: the flag is cleared and seats can activate. Reject: the group ends as expired, so paid members
 * can pay the difference or ask for a refund within the refund window.
 */
export async function reviewGroup(groupId: string, approve: boolean, adminId: string) {
  const data: Prisma.GroupUpdateInput = approve
    ? { flagged: false, reviewedAt: new Date() }
    : { flagged: false, reviewedAt: new Date(), status: "expired", expiresAt: new Date() };
  const updated = await db.group.updateMany({ where: { id: groupId, flagged: true }, data });
  console.info(JSON.stringify({ event: "admin.group_review", groupId, approve, adminId, updated: updated.count }));
  return updated.count > 0;
}

/** A user's wallet, recent coin movements and orders, found by email or user id. */
export async function ledgerFor(query: string) {
  const q = query.trim();
  if (!q) return null;
  const user = await db.user.findFirst({
    where: q.includes("@") ? { email: { equals: q, mode: "insensitive" } } : { id: q },
    select: { id: true, email: true, name: true, plan: true, createdAt: true },
  });
  if (!user) return null;
  const [wallet, ledger, orders, credit] = await Promise.all([
    db.coinWallet.findUnique({ where: { userId: user.id }, select: { balance: true, monthBalance: true, spentTotal: true } }),
    db.coinLedger.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, action: true, reason: true, coins: true, note: true, referenceId: true, createdAt: true } }),
    db.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, kind: true, status: true, totalMinor: true, currency: true, coins: true, processor: true, createdAt: true } }),
    db.walletCredit.aggregate({ where: { userId: user.id }, _sum: { amountKobo: true } }),
  ]);
  return {
    user: { ...user, createdAt: user.createdAt.toISOString() },
    wallet: wallet ?? { balance: 0, monthBalance: 0, spentTotal: 0 },
    creditKobo: Math.max(0, credit._sum.amountKobo ?? 0),
    ledger: ledger.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    orders: orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
  };
}

export type ConfigEditResult = { ok: true } | { ok: false; error: "UNKNOWN" | "INVALID" };

function sameShape(key: keyof PricingRules, value: unknown): boolean {
  const base = PRICING_DEFAULTS[key];
  if (base === null) return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
  if (Array.isArray(base)) return Array.isArray(value) && value.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
  if (typeof base === "number") return typeof value === "number" && Number.isFinite(value) && value >= 0;
  return typeof value === typeof base;
}

/** One pricing rule, checked against the default's type (numbers stay non-negative numbers). */
export async function setPricingRule(key: string, value: unknown, adminId: string): Promise<ConfigEditResult> {
  if (!(key in PRICING_DEFAULTS)) return { ok: false, error: "UNKNOWN" };
  if (!sameShape(key as keyof PricingRules, value)) return { ok: false, error: "INVALID" };
  const json = (value ?? null) as Prisma.InputJsonValue;
  await db.pricingConfig.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
  clearBillingConfigCache();
  console.info(JSON.stringify({ event: "admin.pricing_rule", key, adminId }));
  return { ok: true };
}

/** A package's price, coins and availability. */
export async function setPackage(id: string, input: { priceMinor: number; coins: number; active: boolean }, adminId: string): Promise<ConfigEditResult> {
  const { priceMinor, coins, active } = input;
  if (![priceMinor, coins].every((n) => Number.isInteger(n) && n >= 0)) return { ok: false, error: "INVALID" };
  const updated = await db.packageConfig.updateMany({ where: { id }, data: { priceMinor, coins, active } });
  if (!updated.count) return { ok: false, error: "UNKNOWN" };
  clearBillingConfigCache();
  console.info(JSON.stringify({ event: "admin.package", id, adminId }));
  return { ok: true };
}

/** The coin cost of one action. */
export async function setActionCost(action: string, coins: number, adminId: string): Promise<ConfigEditResult> {
  if (!(action in ACTION_COST_DEFAULTS)) return { ok: false, error: "UNKNOWN" };
  if (!Number.isInteger(coins) || coins < 0) return { ok: false, error: "INVALID" };
  await db.actionCost.upsert({ where: { action }, create: { action, coins }, update: { coins } });
  clearBillingConfigCache();
  console.info(JSON.stringify({ event: "admin.action_cost", action, adminId }));
  return { ok: true };
}
