import "server-only";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  otpauthUrl,
  verifyCode,
} from "./totp";

export const MAX_FAILURES = 5;
export const LOCK_MS = 15 * 60 * 1000;

export type SetupInfo = { secret: string; qrDataUrl: string };

export async function twoFactorEnabled(userId: string): Promise<boolean> {
  const row = await db.adminTotp.findUnique({ where: { userId }, select: { enabledAt: true } });
  return Boolean(row?.enabledAt);
}

/** The pending secret for first-time setup; reused across reloads so a scanned code keeps working. */
export async function setupInfo(userId: string, email: string): Promise<SetupInfo | null> {
  let row = await db.adminTotp.findUnique({ where: { userId } });
  if (row?.enabledAt) return null;
  if (!row) row = await db.adminTotp.create({ data: { userId, secret: encryptSecret(generateSecret()) } });
  const secret = decryptSecret(row.secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl(secret, email), { margin: 1, width: 220 });
  return { secret, qrDataUrl };
}

export type VerifyResult = { ok: true; recoveryCodes?: string[] } | { ok: false; reason: "invalid" | "locked"; lockedUntil?: Date };

async function fail(userId: string, failedCount: number): Promise<VerifyResult> {
  const count = failedCount + 1;
  if (count >= MAX_FAILURES) {
    const lockedUntil = new Date(Date.now() + LOCK_MS);
    await db.adminTotp.update({ where: { userId }, data: { failedCount: 0, lockedUntil } });
    return { ok: false, reason: "locked", lockedUntil };
  }
  await db.adminTotp.update({ where: { userId }, data: { failedCount: count } });
  return { ok: false, reason: "invalid" };
}

/** Confirms first-time setup with a code from the app; returns the recovery codes, shown once. */
export async function confirmSetup(userId: string, code: string): Promise<VerifyResult> {
  const row = await db.adminTotp.findUnique({ where: { userId } });
  if (!row || row.enabledAt) return { ok: false, reason: "invalid" };
  if (row.lockedUntil && row.lockedUntil > new Date()) return { ok: false, reason: "locked", lockedUntil: row.lockedUntil };
  const step = verifyCode(decryptSecret(row.secret), code);
  if (step === null) return fail(userId, row.failedCount);
  const recoveryCodes = generateRecoveryCodes();
  await db.adminTotp.update({
    where: { userId },
    data: { enabledAt: new Date(), lastUsedStep: step, failedCount: 0, lockedUntil: null, recoveryHashes: recoveryCodes.map(hashRecoveryCode) },
  });
  return { ok: true, recoveryCodes };
}

/** A six-digit code from the app, or a one-time recovery code. Five wrong attempts lock entry for 15 minutes. */
export async function verifySignIn(userId: string, input: string): Promise<VerifyResult> {
  const row = await db.adminTotp.findUnique({ where: { userId } });
  if (!row?.enabledAt) return { ok: false, reason: "invalid" };
  if (row.lockedUntil && row.lockedUntil > new Date()) return { ok: false, reason: "locked", lockedUntil: row.lockedUntil };
  const code = input.trim();
  const step = verifyCode(decryptSecret(row.secret), code, { lastUsedStep: row.lastUsedStep });
  if (step !== null) {
    await db.adminTotp.update({ where: { userId }, data: { lastUsedStep: step, failedCount: 0, lockedUntil: null } });
    return { ok: true };
  }
  const hash = hashRecoveryCode(code);
  if (code.length >= 8 && row.recoveryHashes.includes(hash)) {
    await db.adminTotp.update({
      where: { userId },
      data: { recoveryHashes: row.recoveryHashes.filter((h) => h !== hash), failedCount: 0, lockedUntil: null },
    });
    return { ok: true };
  }
  return fail(userId, row.failedCount);
}

/** New recovery codes (the old ones stop working). */
export async function regenerateRecoveryCodes(userId: string): Promise<string[]> {
  const codes = generateRecoveryCodes();
  await db.adminTotp.update({ where: { userId }, data: { recoveryHashes: codes.map(hashRecoveryCode) } });
  return codes;
}

export async function recoveryCodesLeft(userId: string): Promise<number> {
  const row = await db.adminTotp.findUnique({ where: { userId }, select: { recoveryHashes: true } });
  return row?.recoveryHashes.length ?? 0;
}
