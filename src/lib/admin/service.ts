import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { clearBillingConfigCache } from "@/lib/billing/config";
import { writeConfigValue, type ConfigKind } from "@/lib/billing/config-changes";
import { ACTION_COST_DEFAULTS, PRICING_DEFAULTS, type PricingRules } from "@/lib/billing/defaults";
import { db } from "@/lib/db";
import { clearFeedbackConfigCache } from "@/lib/feedback/config";
import { FEEDBACK_CONFIG_DEFAULTS, isFeedbackConfigKey, parseFeedbackValue, siteConfigKey } from "@/lib/feedback/config-schema";
import { clearFlagCache, FLAG_DEFAULTS, FLAG_KEYS, type FlagKey } from "@/lib/flags";
import { recordAudit } from "./audit";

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
export async function reviewGroup(groupId: string, approve: boolean, admin: Admin, reason?: string) {
  const data: Prisma.GroupUpdateInput = approve
    ? { flagged: false, reviewedAt: new Date() }
    : { flagged: false, reviewedAt: new Date(), status: "expired", expiresAt: new Date() };
  const updated = await db.group.updateMany({ where: { id: groupId, flagged: true }, data });
  if (updated.count) {
    await recordAudit(admin, { action: approve ? "group.approve" : "group.reject", targetType: "group", targetId: groupId, before: { flagged: true }, after: data, reason });
  }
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

export type ConfigEditResult = { ok: true; scheduled: boolean } | { ok: false; error: "UNKNOWN" | "INVALID" | "PAST" };

type Admin = { id: string; email: string | null };
export const API_CAP_ACTIONS = ["pause_free", "cheaper_model", "pause_all"] as const;
export type EditOptions = { effectiveAt?: Date | null; reason?: string };

/**
 * Saves one config change as a version. Immediate changes are written now; a future `effectiveAt` leaves
 * the change scheduled until the config loader applies it. Past orders and ledger rows never change.
 */
async function saveChange(admin: Admin, kind: ConfigKind, key: string, before: Record<string, unknown>, after: Record<string, unknown>, opts: EditOptions): Promise<ConfigEditResult> {
  const now = new Date();
  const effectiveAt = opts.effectiveAt ?? now;
  if (effectiveAt.getTime() < now.getTime() - 60_000) return { ok: false, error: "PAST" };
  const scheduled = effectiveAt.getTime() > now.getTime() + 30_000;
  await db.$transaction(async (tx) => {
    await tx.configChange.create({
      data: {
        kind,
        key,
        before: before as Prisma.InputJsonValue,
        after: after as Prisma.InputJsonValue,
        effectiveAt,
        status: scheduled ? "scheduled" : "applied",
        appliedAt: scheduled ? null : now,
        adminId: admin.id,
      },
    });
    if (!scheduled) await writeConfigValue(tx, kind, key, after);
    await recordAudit(admin, { action: scheduled ? `config.${kind}.schedule` : `config.${kind}`, targetType: kind, targetId: key, before, after: { ...after, effectiveAt: effectiveAt.toISOString() }, reason: opts.reason }, tx);
  });
  if (!scheduled) {
    clearBillingConfigCache();
    clearFlagCache();
    clearFeedbackConfigCache();
  }
  return { ok: true, scheduled };
}

export async function cancelConfigChange(admin: Admin, id: string): Promise<boolean> {
  const change = await db.configChange.findUnique({ where: { id } });
  if (!change || change.status !== "scheduled") return false;
  const moved = await db.configChange.updateMany({ where: { id, status: "scheduled" }, data: { status: "cancelled" } });
  if (moved.count) await recordAudit(admin, { action: `config.${change.kind}.cancel`, targetType: change.kind, targetId: change.key, before: change.after });
  return moved.count > 0;
}

export async function configHistory(take = 50) {
  return db.configChange.findMany({ orderBy: { createdAt: "desc" }, take });
}

function sameShape(key: keyof PricingRules, value: unknown): boolean {
  const base = PRICING_DEFAULTS[key];
  if (base === null) return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
  if (Array.isArray(base)) return Array.isArray(value) && value.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
  if (typeof base === "number") return typeof value === "number" && Number.isFinite(value) && value >= 0;
  return typeof value === typeof base;
}

/** One pricing rule, checked against the default's type (numbers stay non-negative numbers). */
export async function setPricingRule(key: string, value: unknown, admin: Admin, opts: EditOptions = {}): Promise<ConfigEditResult> {
  if (!(key in PRICING_DEFAULTS)) return { ok: false, error: "UNKNOWN" };
  if (!sameShape(key as keyof PricingRules, value)) return { ok: false, error: "INVALID" };
  if (key === "apiCapAction" && !(API_CAP_ACTIONS as readonly unknown[]).includes(value)) return { ok: false, error: "INVALID" };
  const row = await db.pricingConfig.findUnique({ where: { key } });
  return saveChange(admin, "pricing", key, { value: row?.value ?? null }, { value: value ?? null }, opts);
}

/** A package's price, coins and availability. */
export async function setPackage(id: string, input: { priceMinor: number; coins: number; active: boolean }, admin: Admin, opts: EditOptions = {}): Promise<ConfigEditResult> {
  const { priceMinor, coins, active } = input;
  if (![priceMinor, coins].every((n) => Number.isInteger(n) && n >= 0)) return { ok: false, error: "INVALID" };
  const row = await db.packageConfig.findUnique({ where: { id } });
  if (!row) return { ok: false, error: "UNKNOWN" };
  return saveChange(admin, "package", id, { priceMinor: row.priceMinor, coins: row.coins, active: row.active }, { priceMinor, coins, active }, opts);
}

/** The coin cost of one action. */
export async function setActionCost(action: string, coins: number, admin: Admin, opts: EditOptions = {}): Promise<ConfigEditResult> {
  if (!(action in ACTION_COST_DEFAULTS)) return { ok: false, error: "UNKNOWN" };
  if (!Number.isInteger(coins) || coins < 0) return { ok: false, error: "INVALID" };
  const row = await db.actionCost.findUnique({ where: { action } });
  return saveChange(admin, "cost", action, { coins: row?.coins ?? null }, { coins }, opts);
}

/** A feedback setting (prompt rules, social handles or caption templates), checked against its schema. */
export async function setFeedbackSetting(key: string, value: unknown, admin: Admin, opts: EditOptions = {}): Promise<ConfigEditResult> {
  if (!isFeedbackConfigKey(key)) return { ok: false, error: "UNKNOWN" };
  const parsed = parseFeedbackValue(key, value);
  if (parsed === null) return { ok: false, error: "INVALID" };
  const rowKey = siteConfigKey(key);
  const row = await db.siteConfig.findUnique({ where: { key: rowKey } });
  return saveChange(admin, "site", rowKey, { value: row?.value ?? FEEDBACK_CONFIG_DEFAULTS[key] }, { value: parsed }, opts);
}

/** A feature switch, applied at once. */
export async function setFlag(key: string, enabled: boolean, admin: Admin): Promise<ConfigEditResult> {
  if (!(FLAG_KEYS as string[]).includes(key)) return { ok: false, error: "UNKNOWN" };
  const row = await db.featureFlag.findUnique({ where: { key } });
  return saveChange(admin, "flag", key, { enabled: row?.enabled ?? FLAG_DEFAULTS[key as FlagKey] }, { enabled }, {});
}
