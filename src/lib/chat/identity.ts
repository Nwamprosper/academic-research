import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { isEnabled } from "@/lib/flags";
import { getCurrentUser } from "@/lib/session";
import type { ChatIdentity } from "./service";

export const VISITOR_COOKIE = "ar_vid";
const VISITOR_MAX_AGE = 365 * 24 * 60 * 60;

/**
 * The signed-in user, or a visitor id from a cookie. With `create`, a visitor without the cookie gets one
 * (route handlers only). Returns null when the chat is switched off or no identity exists.
 */
export async function chatIdentity(options: { create?: boolean } = {}): Promise<ChatIdentity | null> {
  if (!(await isEnabled("chatAssistant"))) return null;
  const user = await getCurrentUser();
  if (user) return { userId: user.id, visitorId: null };
  const jar = await cookies();
  let visitorId = jar.get(VISITOR_COOKIE)?.value ?? null;
  if (visitorId && !/^[0-9a-f-]{36}$/.test(visitorId)) visitorId = null;
  if (!visitorId && options.create) {
    visitorId = randomUUID();
    jar.set(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: VISITOR_MAX_AGE, path: "/" });
  }
  return visitorId ? { userId: null, visitorId } : null;
}
