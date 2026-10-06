/**
 * Group rules (pure; no database). A group needs `groupMinMembers` distinct payers within the window to
 * activate seats, and closes at `groupMaxMembers`.
 */
import { randomInt } from "node:crypto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number, pick: (max: number) => number = randomInt): string {
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[pick(CODE_ALPHABET.length)];
  return out;
}

/** Anonymous group code shown in the Group Pool ("G-7KQ4XM"). */
export function newGroupCode(pick?: (max: number) => number): string {
  return `G-${randomCode(6, pick)}`;
}

/** Personal Seat ID ("SEAT-4KQ9-ZP2M"). */
export function newSeatId(pick?: (max: number) => number): string {
  return `SEAT-${randomCode(4, pick)}-${randomCode(4, pick)}`;
}

export function normaliseSeatId(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith("SEAT") ? raw.slice(4) : raw;
  return body.length === 8 ? `SEAT-${body.slice(0, 4)}-${body.slice(4)}` : input.trim().toUpperCase();
}

export type PayerSeat = { id: string; email: string | null; phone: string | null; payerFingerprint: string | null; deviceId?: string | null; ipHash?: string | null };

/**
 * Distinct payers: seats that share an email, a phone or a card fingerprint count as one person
 * (connected groups, so A~B and B~C make one payer).
 */
export function distinctPayers(seats: PayerSeat[]): number {
  const parent = seats.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const seen = new Map<string, number>();
  seats.forEach((seat, i) => {
    for (const key of [seat.email && `e:${seat.email.toLowerCase()}`, seat.phone && `p:${seat.phone}`, seat.payerFingerprint && `c:${seat.payerFingerprint}`]) {
      if (!key) continue;
      const other = seen.get(key);
      if (other == null) seen.set(key, i);
      else parent[find(i)] = find(other);
    }
  });
  return new Set(seats.map((_, i) => find(i))).size;
}

export type SeatFlag = "shared_device" | "shared_network" | "shared_card";

/** Seats needed on one network before a group is held for review (students often share campus Wi-Fi). */
export const SHARED_NETWORK_SEATS = 3;

/** Flags per seat: a device or card used by another member, or many members on one network. */
export function seatFlags(seats: PayerSeat[]): Map<string, SeatFlag[]> {
  const count = (key: (s: PayerSeat) => string | null | undefined) => {
    const m = new Map<string, number>();
    for (const s of seats) {
      const k = key(s);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const devices = count((s) => s.deviceId);
  const networks = count((s) => s.ipHash);
  const cards = count((s) => s.payerFingerprint);
  const out = new Map<string, SeatFlag[]>();
  for (const s of seats) {
    const flags: SeatFlag[] = [];
    if (s.deviceId && (devices.get(s.deviceId) ?? 0) > 1) flags.push("shared_device");
    if (s.ipHash && (networks.get(s.ipHash) ?? 0) >= SHARED_NETWORK_SEATS) flags.push("shared_network");
    if (s.payerFingerprint && (cards.get(s.payerFingerprint) ?? 0) > 1) flags.push("shared_card");
    out.set(s.id, flags);
  }
  return out;
}

export type GroupLimits = { groupOpenLimit: number; groupWeeklyLimit: number };

/** A user may have `groupOpenLimit` open groups and create `groupWeeklyLimit` per 7 days. */
export function canCreateGroup(open: number, createdThisWeek: number, limits: GroupLimits): "ok" | "open_limit" | "weekly_limit" {
  if (open >= limits.groupOpenLimit) return "open_limit";
  if (createdThisWeek >= limits.groupWeeklyLimit) return "weekly_limit";
  return "ok";
}

/** Seat ID entry lock: `max` wrong attempts in the lock window lock entry until the window passes. */
export function seatEntryLockedUntil(failures: Date[], now: Date, max: number, lockMinutes: number): Date | null {
  const windowMs = lockMinutes * 60 * 1000;
  const recent = failures.filter((d) => now.getTime() - d.getTime() < windowMs).sort((a, b) => a.getTime() - b.getTime());
  if (recent.length < max) return null;
  return new Date(recent[recent.length - max].getTime() + windowMs);
}

export type GroupPhase = "open" | "ready" | "full" | "closed" | "expired";

/**
 * Where a group stands: "open" (collecting, under the minimum), "ready" (minimum reached, still open),
 * "full" (maximum reached), "closed" (window over with enough members) or "expired" (too few members).
 */
export function groupPhase(input: { paidCount: number; expiresAt: Date; status: string }, rules: { groupMinMembers: number; groupMaxMembers: number }, now: Date): GroupPhase {
  if (input.paidCount >= rules.groupMaxMembers) return "full";
  const ended = input.expiresAt.getTime() <= now.getTime() || input.status === "closed" || input.status === "expired";
  if (ended) return input.paidCount >= rules.groupMinMembers ? "closed" : "expired";
  return input.paidCount >= rules.groupMinMembers ? "ready" : "open";
}

/** Seats activate once the minimum is reached and the group is not held for review. */
export function canActivate(phase: GroupPhase, flagged: boolean): boolean {
  return !flagged && (phase === "ready" || phase === "full" || phase === "closed");
}

/** New seats are sold only while the window is open and the group is not full. */
export function acceptsSeats(phase: GroupPhase): boolean {
  return phase === "open" || phase === "ready";
}
