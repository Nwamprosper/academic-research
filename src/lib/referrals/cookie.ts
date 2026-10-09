import "server-only";
import { cookies } from "next/headers";
import { browserId } from "@/lib/security/browser";
import { attachReferral, normaliseReferralCode } from "./service";

export const REFERRAL_COOKIE = "ar_ref";
export const REFERRAL_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

/** The referral code from a link opened in this browser (`/join/CODE`, or the older `/r/CODE`), if any. */
export async function referralCookie(): Promise<string | null> {
  const store = await cookies().catch(() => null);
  return normaliseReferralCode(store?.get(REFERRAL_COOKIE)?.value);
}

/** Links a just-created account to the referrer whose link was opened in this browser (once). */
export async function attachReferralFromCookie(userId: string): Promise<boolean> {
  const code = await referralCookie();
  if (!code) return false;
  const attached = await attachReferral(userId, code, { deviceId: await browserId(false) });
  try {
    (await cookies()).delete(REFERRAL_COOKIE);
  } catch {
    // Read-only context: the cookie expires on its own, and a second attach is refused.
  }
  return attached;
}
