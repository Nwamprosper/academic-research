import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { saltedHash } from "@/lib/security/hash";
import { normaliseNigerianPhone } from "./format";

const CODE_MINUTES = 10;
const MAX_CODES_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
const TIMEOUT_MS = 15_000;

export type PhoneError = "INVALID_PHONE" | "IN_USE" | "TOO_MANY" | "SEND_FAILED" | "WRONG_CODE";

function termiiKey() {
  return process.env.TERMII_API_KEY?.trim() ?? "";
}

function termiiBase() {
  return (process.env.TERMII_BASE_URL?.trim() || "https://api.ng.termii.com").replace(/\/$/, "");
}

export function phoneCodesConfigured(): boolean {
  return termiiKey().length > 0 || process.env.NODE_ENV !== "production";
}

async function termii<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`${termiiBase()}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: termiiKey(), ...body }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const json = (await response.json().catch(() => null)) as T | null;
  if (!response.ok || !json) throw new Error(`Termii ${response.status}`);
  return json;
}

/**
 * Sends a 6-digit code by SMS (Termii token API keeps the code; we keep its pin id). Without a Termii key
 * outside production, the code is returned for display so the flow can be tested.
 */
export async function sendPhoneCode(userId: string, raw: string): Promise<{ ok: true; devCode?: string } | { ok: false; error: PhoneError }> {
  const phone = normaliseNigerianPhone(raw);
  if (!phone) return { ok: false, error: "INVALID_PHONE" };
  const owner = await db.user.findUnique({ where: { phone }, select: { id: true } });
  if (owner && owner.id !== userId) return { ok: false, error: "IN_USE" };
  const recent = await db.phoneCode.count({ where: { userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } });
  if (recent >= MAX_CODES_PER_HOUR) return { ok: false, error: "TOO_MANY" };
  const expiresAt = new Date(Date.now() + CODE_MINUTES * 60 * 1000);

  if (termiiKey()) {
    try {
      const data = await termii<{ pinId?: string; pin_id?: string }>("/api/sms/otp/send", {
        message_type: "NUMERIC",
        to: phone.slice(1),
        from: process.env.TERMII_SENDER_ID?.trim() || "N-Alert",
        channel: "dnd",
        pin_attempts: MAX_ATTEMPTS,
        pin_time_to_live: CODE_MINUTES,
        pin_length: 6,
        pin_placeholder: "< 1234 >",
        message_text: "Your Academic Research code is < 1234 >. It expires in 10 minutes.",
        pin_type: "NUMERIC",
      });
      const pinId = data.pinId ?? data.pin_id;
      if (!pinId) return { ok: false, error: "SEND_FAILED" };
      await db.phoneCode.create({ data: { userId, phone, pinId, expiresAt } });
      return { ok: true };
    } catch (error) {
      console.error(JSON.stringify({ event: "phone.send_failed", error: error instanceof Error ? error.message : "UnknownError" }));
      return { ok: false, error: "SEND_FAILED" };
    }
  }
  if (process.env.NODE_ENV === "production") return { ok: false, error: "SEND_FAILED" };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.phoneCode.create({ data: { userId, phone, codeHash: saltedHash(`otp:${phone}:${code}`), expiresAt } });
  return { ok: true, devCode: code };
}

/** Checks the latest code; on success the phone number is saved as verified on the account. */
export async function verifyPhoneCode(userId: string, code: string): Promise<{ ok: true; phone: string } | { ok: false; error: PhoneError }> {
  const entry = await db.phoneCode.findFirst({ where: { userId, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
  if (!entry || entry.attempts >= MAX_ATTEMPTS) return { ok: false, error: "WRONG_CODE" };
  const pin = code.replace(/\D/g, "");
  await db.phoneCode.update({ where: { id: entry.id }, data: { attempts: { increment: 1 } } });
  let ok = false;
  if (entry.pinId) {
    try {
      const data = await termii<{ verified?: boolean | string }>("/api/sms/otp/verify", { pin_id: entry.pinId, pin });
      ok = data.verified === true || String(data.verified).toLowerCase() === "true";
    } catch {
      ok = false;
    }
  } else if (entry.codeHash) {
    ok = entry.codeHash === saltedHash(`otp:${entry.phone}:${pin}`);
  }
  if (!ok) return { ok: false, error: "WRONG_CODE" };
  const owner = await db.user.findUnique({ where: { phone: entry.phone }, select: { id: true } });
  if (owner && owner.id !== userId) return { ok: false, error: "IN_USE" };
  await db.$transaction([
    db.phoneCode.update({ where: { id: entry.id }, data: { usedAt: new Date() } }),
    db.user.update({ where: { id: userId }, data: { phone: entry.phone, phoneVerifiedAt: new Date() } }),
  ]);
  return { ok: true, phone: entry.phone };
}
