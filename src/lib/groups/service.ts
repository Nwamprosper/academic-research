import "server-only";
import type { Order, Prisma } from "@/generated/prisma/client";
import { getPackage, getPricing } from "@/lib/billing/config";
import { creditCoins, lockWallet } from "@/lib/billing/gate";
import { db } from "@/lib/db";
import type { RequestContext } from "@/lib/security/request";
import { groupRisk } from "./risk";
import {
  acceptsSeats,
  canActivate,
  canCreateGroup,
  distinctPayers,
  groupPhase,
  newGroupCode,
  newSeatId,
  normaliseSeatId,
  seatEntryLockedUntil,
  seatFlags,
  type GroupPhase,
} from "./rules";

type Client = typeof db | Prisma.TransactionClient;
const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type GroupError =
  | "PHONE_REQUIRED"
  | "NOT_FOUND"
  | "CLOSED"
  | "OPEN_LIMIT"
  | "WEEKLY_LIMIT"
  | "ALREADY_MEMBER"
  | "UNKNOWN_PACKAGE"
  | "LOCKED"
  | "WRONG_SEAT"
  | "NOT_READY"
  | "FLAGGED";

function log(event: string, detail: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ event: `groups.${event}`, ...detail }));
}

async function requirePhone(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { phoneVerifiedAt: true, phone: true } });
  return user.phoneVerifiedAt && user.phone ? user.phone : null;
}

async function uniqueSeatId(client: Client): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const seatId = newSeatId();
    if (!(await client.groupSeat.findUnique({ where: { seatId }, select: { id: true } }))) return seatId;
  }
  throw new Error("Seat ID collision");
}

async function uniqueGroupCode(client: Client): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const code = newGroupCode();
    if (!(await client.group.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error("Group code collision");
}

/** Creates a group for a package (window starts now) with the creator's own unpaid seat. */
export async function createGroup(userId: string, packageId: string, ctx: RequestContext): Promise<{ ok: true; code: string; seatRowId: string } | { ok: false; error: GroupError }> {
  const phone = await requirePhone(userId);
  if (!phone) return { ok: false, error: "PHONE_REQUIRED" };
  const pkg = await getPackage(packageId);
  if (!pkg || pkg.kind !== "package" || pkg.currency !== "NGN" || !pkg.active) return { ok: false, error: "UNKNOWN_PACKAGE" };
  const pricing = await getPricing();
  const now = new Date();
  const [open, recent] = await Promise.all([
    db.group.count({ where: { creatorId: userId, status: "open", expiresAt: { gt: now } } }),
    db.group.count({ where: { creatorId: userId, createdAt: { gt: new Date(now.getTime() - WEEK_MS) } } }),
  ]);
  const allowed = canCreateGroup(open, recent, pricing);
  if (allowed === "open_limit") return { ok: false, error: "OPEN_LIMIT" };
  if (allowed === "weekly_limit") return { ok: false, error: "WEEKLY_LIMIT" };
  const created = await db.$transaction(async (tx) => {
    const group = await tx.group.create({
      data: { code: await uniqueGroupCode(tx), creatorId: userId, packageId, expiresAt: new Date(now.getTime() + pricing.groupWindowHours * 60 * 60 * 1000) },
    });
    const seat = await tx.groupSeat.create({
      data: { groupId: group.id, userId, seatId: await uniqueSeatId(tx), phone, deviceId: ctx.deviceId, ipHash: ctx.ipHash },
    });
    return { code: group.code, seatRowId: seat.id };
  }, TX_OPTIONS);
  log("created", { code: created.code, packageId });
  return { ok: true, ...created };
}

/** Takes an unpaid seat in an open group (one seat per person per group). */
export async function joinGroup(userId: string, code: string, ctx: RequestContext): Promise<{ ok: true; seatRowId: string } | { ok: false; error: GroupError }> {
  const phone = await requirePhone(userId);
  if (!phone) return { ok: false, error: "PHONE_REQUIRED" };
  const group = await db.group.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!group) return { ok: false, error: "NOT_FOUND" };
  const pricing = await getPricing();
  if (!acceptsSeats(groupPhase(group, pricing, new Date()))) return { ok: false, error: "CLOSED" };
  const existing = await db.groupSeat.findUnique({ where: { groupId_userId: { groupId: group.id, userId } } });
  if (existing) {
    if (existing.status === "pending") return { ok: true, seatRowId: existing.id };
    return { ok: false, error: "ALREADY_MEMBER" };
  }
  try {
    const seat = await db.groupSeat.create({ data: { groupId: group.id, userId, seatId: await uniqueSeatId(db), phone, deviceId: ctx.deviceId, ipHash: ctx.ipHash } });
    return { ok: true, seatRowId: seat.id };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return { ok: false, error: "ALREADY_MEMBER" };
    throw error;
  }
}

/**
 * A seat was paid (inside fulfilment). The seat is bound to the payer, the group's distinct payers and
 * flags are recounted, and a pending group-seat entitlement waits for activation. A payment that arrives
 * after the group filled or its window ended makes the seat "late": not counted, never activated, and
 * offered the same conversion or refund as a group that missed its minimum. Returns false: the tier
 * changes only when the seat is activated.
 */
export async function seatPaid(tx: Prisma.TransactionClient, order: Order): Promise<boolean> {
  if (!order.groupSeatId || !order.userId) return false;
  const seat = await tx.groupSeat.findUnique({ where: { id: order.groupSeatId } });
  if (!seat) return false;
  // Two payments for the last place are settled one after the other.
  await tx.$queryRaw`SELECT "id" FROM "Group" WHERE "id" = ${seat.groupId} FOR UPDATE`;
  const group = await tx.group.findUniqueOrThrow({ where: { id: seat.groupId } });
  const late = !acceptsSeats(groupPhase(group, await getPricing(), new Date()));
  const payment = await tx.payment.findFirst({ where: { orderId: order.id, status: "success" }, select: { payerFingerprint: true } });
  await tx.groupSeat.update({
    where: { id: seat.id },
    data: { status: late ? "late" : "paid", paidAt: new Date(), orderId: order.id, payerFingerprint: payment?.payerFingerprint ?? null },
  });
  const items = order.items as unknown as { packageId: string; coins: number }[];
  await tx.entitlement.upsert({
    where: { groupSeatId: seat.id },
    create: { userId: order.userId, type: "group_seat", packageId: items[0].packageId, coinsGranted: items[0].coins, orderId: order.id, groupSeatId: seat.id, status: "pending" },
    update: {},
  });
  if (late) log("late_seat", { groupId: seat.groupId });
  else await refreshGroup(tx, seat.groupId);
  return false;
}

/** Recounts distinct payers, raises review flags and moves the status (open, full, closed, expired). */
export async function refreshGroup(client: Client, groupId: string) {
  const group = await client.group.findUniqueOrThrow({ where: { id: groupId } });
  const seats = await client.groupSeat.findMany({
    where: { groupId, status: { in: ["paid", "activated"] } },
    select: { id: true, phone: true, payerFingerprint: true, deviceId: true, ipHash: true, paidAt: true, user: { select: { email: true, createdAt: true } } },
  });
  const payerSeats = seats.map((s) => ({ id: s.id, email: s.user.email, phone: s.phone, payerFingerprint: s.payerFingerprint, deviceId: s.deviceId, ipHash: s.ipHash }));
  const paidCount = distinctPayers(payerSeats);
  const flags = seatFlags(payerSeats);
  for (const seat of seats) {
    const seatFlagsList = flags.get(seat.id) ?? [];
    await client.groupSeat.update({ where: { id: seat.id }, data: { flags: seatFlagsList } });
  }
  const pricing = await getPricing();
  const risk = groupRisk(
    seats.map((s) => ({ id: s.id, deviceId: s.deviceId, ipHash: s.ipHash, payerFingerprint: s.payerFingerprint, paidAt: s.paidAt ?? new Date(), userCreatedAt: s.user.createdAt })),
    pricing,
  );
  const reasons = risk.hold ? risk.reasons : [];
  const phase = groupPhase({ paidCount, expiresAt: group.expiresAt, status: group.status }, pricing, new Date());
  const status = phase === "full" ? "full" : phase === "closed" ? "closed" : phase === "expired" ? "expired" : "open";
  // Held automatically only at high risk; a reviewed group stays cleared unless a new kind of signal appears.
  const known = group.flagReason ? group.flagReason.split(",") : [];
  const fresh = reasons.filter((r) => !known.includes(r));
  const flagged = group.reviewedAt ? risk.hold && fresh.length > 0 : risk.hold;
  // A manual hold stays until reviewed.
  const manual = group.flagged && group.flagReason === "manual" && !group.reviewedAt;
  await client.group.update({
    where: { id: groupId },
    data: {
      paidCount,
      status,
      flagged: flagged || manual,
      flagReason: manual ? "manual" : reasons.length ? reasons.join(",") : null,
      ...(flagged && group.reviewedAt && fresh.length ? { reviewedAt: null } : {}),
    },
  });
  if (flagged && !group.flagged) log("flagged", { groupId, reasons, score: risk.score });
  return { paidCount, status, flagged: flagged || manual };
}

export type SeatActivation = { ok: true; coins: number } | { ok: false; error: GroupError; until?: string };

/**
 * "Activate my plan": the Seat ID must belong to the signed-in user's paid seat in a group that reached
 * the minimum and is not held for review. 5 wrong entries lock entry for 30 minutes.
 */
export async function activateSeat(userId: string, input: string): Promise<SeatActivation> {
  const pricing = await getPricing();
  const now = new Date();
  const failures = await db.seatAttempt.findMany({
    where: { userId, ok: false, createdAt: { gt: new Date(now.getTime() - pricing.seatLockMinutes * 60 * 1000) } },
    select: { createdAt: true },
  });
  const lockedUntil = seatEntryLockedUntil(failures.map((f) => f.createdAt), now, pricing.seatMaxAttempts, pricing.seatLockMinutes);
  if (lockedUntil) return { ok: false, error: "LOCKED", until: lockedUntil.toISOString() };

  const seat = await db.groupSeat.findUnique({ where: { seatId: normaliseSeatId(input) }, include: { group: true } });
  if (!seat || seat.userId !== userId || (seat.status !== "paid" && seat.status !== "activated")) {
    await db.seatAttempt.create({ data: { userId, ok: false } });
    return { ok: false, error: "WRONG_SEAT" };
  }
  await db.seatAttempt.create({ data: { userId, ok: true } });
  if (seat.status === "activated") {
    const ent = await db.entitlement.findUnique({ where: { groupSeatId: seat.id }, select: { coinsGranted: true } });
    return { ok: true, coins: ent?.coinsGranted ?? 0 };
  }
  const refreshed = await refreshGroup(db, seat.groupId);
  const phase = groupPhase({ paidCount: refreshed.paidCount, expiresAt: seat.group.expiresAt, status: refreshed.status }, pricing, now);
  if (refreshed.flagged) return { ok: false, error: "FLAGGED" };
  if (!canActivate(phase, refreshed.flagged)) return { ok: false, error: "NOT_READY" };

  const coins = await db.$transaction(async (tx) => {
    const moved = await tx.groupSeat.updateMany({ where: { id: seat.id, status: "paid" }, data: { status: "activated", activatedAt: new Date() } });
    const entitlement = await tx.entitlement.findUnique({ where: { groupSeatId: seat.id } });
    if (!moved.count || !entitlement) return entitlement?.coinsGranted ?? 0;
    await tx.entitlement.update({ where: { id: entitlement.id }, data: { status: "active" } });
    await lockWallet(tx, userId);
    await creditCoins(tx, userId, entitlement.coinsGranted, { action: "seat", reason: "purchase", entitlementId: entitlement.id, referenceId: seat.groupId, note: entitlement.packageId });
    await tx.user.update({ where: { id: userId }, data: { plan: "paid" } });
    return entitlement.coinsGranted;
  }, TX_OPTIONS);
  log("activated", { groupId: seat.groupId });
  return { ok: true, coins };
}

/** Nightly: groups whose window ended become "closed" (enough members) or "expired" (too few). */
export async function expireGroups(now = new Date()): Promise<number> {
  const due = await db.group.findMany({ where: { status: "open", expiresAt: { lte: now } }, select: { id: true } });
  for (const g of due) await refreshGroup(db, g.id);
  return due.length;
}

export type PoolCard = { code: string; packageId: string; paidCount: number; max: number; min: number; createdAt: string; expiresAt: string; phase: GroupPhase };

/** The Group Pool: open groups, anonymous (code, package, members, age, time left). */
export async function poolGroups(packageId?: string): Promise<PoolCard[]> {
  const pricing = await getPricing();
  const now = new Date();
  const groups = await db.group.findMany({
    where: { status: "open", expiresAt: { gt: now }, flagged: false, ...(packageId ? { packageId } : {}) },
    orderBy: [{ paidCount: "desc" }, { expiresAt: "asc" }],
    take: 60,
  });
  return groups.map((g) => ({
    code: g.code,
    packageId: g.packageId,
    paidCount: g.paidCount,
    max: pricing.groupMaxMembers,
    min: pricing.groupMinMembers,
    createdAt: g.createdAt.toISOString(),
    expiresAt: g.expiresAt.toISOString(),
    phase: groupPhase(g, pricing, now),
  }));
}

/** A member's view of one group: progress, their seat, and what they can do next. */
export async function groupForMember(userId: string, code: string) {
  const group = await db.group.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!group) return null;
  const [seat, pricing] = await Promise.all([db.groupSeat.findUnique({ where: { groupId_userId: { groupId: group.id, userId } } }), getPricing()]);
  const phase = groupPhase(group, pricing, new Date());
  return {
    code: group.code,
    packageId: group.packageId,
    paidCount: group.paidCount,
    min: pricing.groupMinMembers,
    max: pricing.groupMaxMembers,
    expiresAt: group.expiresAt.toISOString(),
    phase,
    flagged: group.flagged,
    seat: seat ? { id: seat.id, seatId: seat.status === "pending" ? null : seat.seatId, status: seat.status } : null,
    canActivate: canActivate(phase, group.flagged),
    canConvert: seat?.status === "late" || (phase === "expired" && seat?.status === "paid"),
  };
}

/** Groups the user holds a seat in, newest first (dashboard and Group Pool). */
export async function myGroups(userId: string) {
  const seats = await db.groupSeat.findMany({ where: { userId }, include: { group: true }, orderBy: { createdAt: "desc" }, take: 10 });
  const pricing = await getPricing();
  const now = new Date();
  return seats.map((s) => ({ code: s.group.code, packageId: s.group.packageId, status: s.status, phase: groupPhase(s.group, pricing, now), paidCount: s.group.paidCount, min: pricing.groupMinMembers }));
}
