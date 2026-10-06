import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "ar_bid";
const MAX_AGE = 2 * 365 * 24 * 60 * 60;

/**
 * A long-lived random id for this browser, the same across accounts, used only for abuse checks (shared
 * devices in groups, self-referrals). Created when missing where cookies can be set (actions, routes).
 */
export async function browserId(create = true): Promise<string | null> {
  const store = await cookies().catch(() => null);
  if (!store) return null;
  const existing = store.get(COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) return existing;
  if (!create) return null;
  const id = randomBytes(18).toString("base64url");
  try {
    store.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: MAX_AGE, path: "/" });
    return id;
  } catch {
    // Server components cannot set cookies; the next action or sign-in will.
    return null;
  }
}
