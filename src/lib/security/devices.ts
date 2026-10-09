import "server-only";
import { randomBytes } from "node:crypto";
import { getPricing } from "@/lib/billing/config";
import { db } from "@/lib/db";

/** Sessions re-check their device and session version at most this often. */
export const DEVICE_CHECK_MS = 5 * 60 * 1000;

export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return "Unknown browser";
  const os = /Android/i.test(userAgent)
    ? "Android"
    : /iPhone|iPad/i.test(userAgent)
      ? "iPhone or iPad"
      : /Windows/i.test(userAgent)
        ? "Windows"
        : /Mac OS/i.test(userAgent)
          ? "Mac"
          : /Linux/i.test(userAgent)
            ? "Linux"
            : "Other";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Chrome\//.test(userAgent) ? "Chrome" : /Firefox\//.test(userAgent) ? "Firefox" : /Safari\//.test(userAgent) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

/**
 * A new sign-in: the device is recorded and, past the limit, the least recently used devices are signed
 * out (their sessions end at their next check). Returns the device key and the user's session version.
 */
export async function registerDevice(userId: string, info: { label?: string | null; ipHash?: string | null; browserId?: string | null } = {}) {
  const [{ maxDevices }, user] = await Promise.all([getPricing(), db.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionVersion: true } })]);
  const deviceKey = randomBytes(18).toString("base64url");
  await db.userDevice.create({ data: { userId, deviceKey, browserId: info.browserId ?? null, label: info.label ?? null, ipHash: info.ipHash ?? null } });
  const active = await db.userDevice.findMany({ where: { userId, revokedAt: null }, orderBy: { lastSeenAt: "desc" }, select: { id: true } });
  const extra = active.slice(Math.max(1, maxDevices)).map((d) => d.id);
  if (extra.length) await db.userDevice.updateMany({ where: { id: { in: extra } }, data: { revokedAt: new Date() } });
  return { deviceKey, sessionVersion: user.sessionVersion };
}

/** Whether a session token is still allowed: device not signed out and no "sign out of all devices" since. */
export async function sessionStillValid(userId: string, deviceKey: string | undefined, sessionVersion: number | undefined): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { sessionVersion: true } });
  if (!user) return false;
  if ((sessionVersion ?? 0) !== user.sessionVersion) return false;
  if (!deviceKey) return true;
  const device = await db.userDevice.findUnique({ where: { deviceKey }, select: { userId: true, revokedAt: true } });
  if (!device || device.userId !== userId || device.revokedAt) return false;
  await db.userDevice.update({ where: { deviceKey }, data: { lastSeenAt: new Date() } });
  return true;
}

/**
 * Ends every session; spending waits until the email address is confirmed again, and groups until the phone
 * number is (the number stays on the account, so nobody else can take it meanwhile).
 */
export async function signOutEverywhere(userId: string) {
  const now = new Date();
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 }, reverifyRequiredAt: now, phoneVerifiedAt: null } }),
    db.userDevice.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
  ]);
}

export async function listDevices(userId: string) {
  return db.userDevice.findMany({ where: { userId, revokedAt: null }, orderBy: { lastSeenAt: "desc" }, select: { id: true, label: true, lastSeenAt: true, deviceKey: true } });
}

export async function revokeDevice(userId: string, id: string) {
  await db.userDevice.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
}
