import "server-only";
import { getPricing } from "@/lib/billing/config";
import { db } from "@/lib/db";
import { groupRisk, type GroupRisk } from "@/lib/groups/risk";
import { groupPhase } from "@/lib/groups/rules";
import { refreshGroup } from "@/lib/groups/service";
import type { AdminUser } from "./access";
import { recordAudit } from "./audit";

export type GroupTab = "live" | "review" | "ended";
export const GROUP_TABS: GroupTab[] = ["live", "review", "ended"];

const DAY_MS = 24 * 60 * 60 * 1000;

type SeatRow = { id: string; deviceId: string | null; ipHash: string | null; payerFingerprint: string | null; paidAt: Date | null; user: { createdAt: Date } };

function riskOf(seats: SeatRow[], rules: Parameters<typeof groupRisk>[1]): GroupRisk {
  return groupRisk(
    seats.map((s) => ({ id: s.id, deviceId: s.deviceId, ipHash: s.ipHash, payerFingerprint: s.payerFingerprint, paidAt: s.paidAt, userCreatedAt: s.user.createdAt })),
    rules,
  );
}

/** Live board (open groups, riskiest first), review queue (held), or groups that ended in the last 14 days. */
export async function groupBoard(tab: GroupTab) {
  const rules = await getPricing();
  const now = new Date();
  const where =
    tab === "review"
      ? { flagged: true }
      : tab === "live"
        ? { status: { in: ["open", "full"] }, expiresAt: { gt: now }, flagged: false }
        : { status: { in: ["closed", "expired"] }, updatedAt: { gt: new Date(now.getTime() - 14 * DAY_MS) } };
  const groups = await db.group.findMany({
    where,
    orderBy: tab === "ended" ? { updatedAt: "desc" } : { expiresAt: "asc" },
    take: 100,
    include: {
      seats: {
        where: { status: { in: ["paid", "late", "activated", "converted", "refunded"] } },
        select: { id: true, deviceId: true, ipHash: true, payerFingerprint: true, paidAt: true, status: true, user: { select: { createdAt: true } } },
      },
      _count: { select: { seats: true } },
    },
  });
  const rows = groups.map((g) => {
    const risk = riskOf(g.seats.filter((s) => s.status === "paid" || s.status === "activated"), rules);
    return {
      id: g.id,
      code: g.code,
      packageId: g.packageId,
      paidCount: g.paidCount,
      joined: g._count.seats,
      min: rules.groupMinMembers,
      max: rules.groupMaxMembers,
      phase: groupPhase(g, rules, now),
      flagReason: g.flagReason,
      expiresAt: g.expiresAt,
      createdAt: g.createdAt,
      risk,
    };
  });
  if (tab === "live") rows.sort((a, b) => b.risk.score - a.risk.score || a.expiresAt.getTime() - b.expiresAt.getTime());
  return rows;
}

export type TimelineEvent = { at: Date; kind: string; detail?: string };

/** One group: seats, risk, and a timeline of joins, payments, activations and admin decisions. */
export async function groupDetail(id: string) {
  const group = await db.group.findUnique({
    where: { id },
    include: {
      seats: { orderBy: { createdAt: "asc" }, include: { user: { select: { id: true, email: true, createdAt: true } } } },
      orders: { select: { id: true, status: true, totalMinor: true, currency: true, createdAt: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!group) return null;
  const [rules, audits] = await Promise.all([
    getPricing(),
    db.adminAudit.findMany({ where: { targetType: "group", targetId: id }, orderBy: { createdAt: "asc" }, select: { action: true, reason: true, createdAt: true, adminEmail: true } }),
  ]);
  const risk = riskOf(group.seats.filter((s) => s.status === "paid" || s.status === "activated"), rules);
  const events: TimelineEvent[] = [{ at: group.createdAt, kind: "created" }];
  group.seats.forEach((s, i) => {
    const who = `#${i + 1}`;
    events.push({ at: s.createdAt, kind: "joined", detail: who });
    if (s.paidAt) events.push({ at: s.paidAt, kind: "paid", detail: who });
    if (s.activatedAt) events.push({ at: s.activatedAt, kind: "activated", detail: who });
    if (s.status === "converted" || s.status === "refunded") events.push({ at: s.updatedAt, kind: s.status, detail: who });
  });
  for (const a of audits) events.push({ at: a.createdAt, kind: a.action, detail: a.reason ?? undefined });
  if (group.expiresAt.getTime() <= Date.now()) events.push({ at: group.expiresAt, kind: "window_ended" });
  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  return { group, risk, events, phase: groupPhase(group, rules, new Date()), min: rules.groupMinMembers, max: rules.groupMaxMembers };
}

/** Pool health over the last 30 days: how many groups fill, how long they take, and how often they are held. */
export async function poolHealth() {
  const since = new Date(Date.now() - 30 * DAY_MS);
  const [open, ended, held, seats] = await Promise.all([
    db.group.count({ where: { status: { in: ["open", "full"] }, expiresAt: { gt: new Date() } } }),
    db.group.findMany({ where: { createdAt: { gt: since }, status: { in: ["closed", "expired", "full"] } }, select: { status: true, paidCount: true, createdAt: true, updatedAt: true } }),
    db.group.count({ where: { createdAt: { gt: since }, OR: [{ flagged: true }, { reviewedAt: { not: null } }] } }),
    db.groupSeat.groupBy({ by: ["status"], where: { createdAt: { gt: since } }, _count: { _all: true } }),
  ]);
  const rules = await getPricing();
  const filled = ended.filter((g) => g.paidCount >= rules.groupMinMembers);
  const created = await db.group.count({ where: { createdAt: { gt: since } } });
  const hours = filled.map((g) => (g.updatedAt.getTime() - g.createdAt.getTime()) / 3_600_000).sort((a, b) => a - b);
  const seatCount = (status: string) => seats.find((s) => s.status === status)?._count._all ?? 0;
  return {
    open,
    created,
    fillRate: ended.length ? filled.length / ended.length : null,
    medianHoursToFill: hours.length ? hours[Math.floor(hours.length / 2)] : null,
    heldRate: created ? held / created : null,
    seatsPaid: seatCount("paid") + seatCount("activated"),
    seatsConverted: seatCount("converted"),
    seatsRefunded: seatCount("refunded"),
    seatsPending: seatCount("pending"),
  };
}

/** Holds a group for review by hand (seats stop activating until it is approved). */
export async function holdGroup(admin: AdminUser, groupId: string, reason: string) {
  const updated = await db.group.updateMany({ where: { id: groupId, flagged: false }, data: { flagged: true, flagReason: "manual", reviewedAt: null } });
  if (updated.count) await recordAudit(admin, { action: "group.hold", targetType: "group", targetId: groupId, after: { flagged: true }, reason });
  return updated.count > 0;
}

/** Extends an open group's window by some hours (at most 72), for outages or slow payments. */
export async function extendGroup(admin: AdminUser, groupId: string, hours: number, reason: string) {
  if (!Number.isInteger(hours) || hours < 1 || hours > 72) return false;
  const group = await db.group.findUnique({ where: { id: groupId }, select: { expiresAt: true, status: true } });
  if (!group || group.status !== "open") return false;
  const base = Math.max(group.expiresAt.getTime(), Date.now());
  const expiresAt = new Date(base + hours * 3_600_000);
  await db.group.update({ where: { id: groupId }, data: { expiresAt } });
  await recordAudit(admin, { action: "group.extend", targetType: "group", targetId: groupId, before: { expiresAt: group.expiresAt }, after: { expiresAt }, reason });
  return true;
}

/** Re-runs the counts and risk checks for one group. */
export async function recheckGroup(groupId: string) {
  return refreshGroup(db, groupId);
}
