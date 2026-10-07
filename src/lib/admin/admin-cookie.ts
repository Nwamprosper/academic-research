import { createHmac, timingSafeEqual } from "node:crypto";

/** Set after a correct two-factor code: valid for 12 hours, and ends after 30 minutes without admin activity. */
export const ADMIN_COOKIE = "ar_admin_2fa";
export const ADMIN_MAX_MS = 12 * 60 * 60 * 1000;
export const ADMIN_IDLE_MS = 30 * 60 * 1000;

type Payload = { u: string; iat: number; last: number };

function sign(body: string): string {
  return createHmac("sha256", `admin-cookie:${process.env.AUTH_SECRET ?? "dev-secret"}`).update(body).digest("base64url");
}

export function issueAdminToken(userId: string, now = Date.now(), iat = now): string {
  const body = Buffer.from(JSON.stringify({ u: userId, iat, last: now } satisfies Payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readAdminToken(token: string | undefined, userId: string, now = Date.now()): Payload | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload;
    if (payload.u !== userId) return null;
    if (now - payload.iat > ADMIN_MAX_MS || now - payload.last > ADMIN_IDLE_MS) return null;
    return payload;
  } catch {
    return null;
  }
}
