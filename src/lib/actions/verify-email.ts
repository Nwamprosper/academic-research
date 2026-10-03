"use server";

import { sendVerificationLink } from "@/lib/auth/verification";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";
import { getCurrentUser } from "@/lib/session";

export type ResendResult = { ok: boolean; message: string; devUrl?: string };

/** "Resend link" in the app-shell banner; at most one link per minute. */
export async function resendVerificationAction(): Promise<ResendResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: VERIFY_EMAIL_COPY.sendFailed };
  const result = await sendVerificationLink(user.id);
  if (result.ok) return { ok: true, message: VERIFY_EMAIL_COPY.sent, devUrl: result.devUrl };
  const messages = {
    already_verified: VERIFY_EMAIL_COPY.alreadyVerified,
    too_soon: VERIFY_EMAIL_COPY.tooSoon,
    no_email: VERIFY_EMAIL_COPY.sendFailed,
    send_failed: VERIFY_EMAIL_COPY.sendFailed,
  };
  return { ok: false, message: messages[result.error] };
}
