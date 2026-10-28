import "server-only";
import { db } from "@/lib/db";
import { emailConfigured, sendVerificationEmail } from "@/lib/email";
import { sendWelcomeEmail } from "@/lib/email/send";
import { createResetToken, hashToken } from "@/lib/tokens";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
/** One link per minute per user. */
export const RESEND_INTERVAL_MS = 60 * 1000;

export type SendResult =
  | { ok: true; devUrl?: string }
  | { ok: false; error: "already_verified" | "too_soon" | "no_email" | "send_failed" };

/**
 * Creates a 24h verification token (stored hashed) and emails the link. Without Resend in
 * development the link is logged and returned so the page can show it, as for password resets.
 */
export async function sendVerificationLink(userId: string): Promise<SendResult> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true, reverifyRequiredAt: true } });
  if (!user?.email) return { ok: false, error: "no_email" };
  if (user.emailVerified && !user.reverifyRequiredAt) return { ok: false, error: "already_verified" };

  const recent = await db.verificationToken.findFirst({
    where: { userId, createdAt: { gt: new Date(Date.now() - RESEND_INTERVAL_MS) } },
    select: { id: true },
  });
  if (recent) return { ok: false, error: "too_soon" };

  if (!emailConfigured() && process.env.NODE_ENV === "production") {
    console.error("Email verification requested but RESEND_API_KEY / EMAIL_FROM are not set.");
    return { ok: false, error: "send_failed" };
  }

  const { token, tokenHash } = createResetToken();
  const record = await db.verificationToken.create({ data: { userId, tokenHash, expiresAt: new Date(Date.now() + TOKEN_TTL_MS) } });
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const url = `${appUrl}/verify-email?token=${token}`;

  if (emailConfigured()) {
    try {
      await sendVerificationEmail(user.email, url);
      return { ok: true };
    } catch (error) {
      console.error(error);
      // A link that never arrived must not hold back "Resend link" for a minute.
      await db.verificationToken.delete({ where: { id: record.id } }).catch(() => undefined);
      return { ok: false, error: "send_failed" };
    }
  }
  console.info(`[dev] Email verification link for ${user.email}: ${url}`);
  return { ok: true, devUrl: url };
}

/**
 * Marks the email verified when the token is valid, unused and unexpired. Also ends the re-verification
 * required after "Sign out of all devices".
 */
export async function verifyEmailToken(token: string): Promise<boolean> {
  const record = await db.verificationToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) return false;
  const now = new Date();
  await db.$transaction([
    db.user.update({ where: { id: record.userId }, data: { emailVerified: now, reverifyRequiredAt: null } }),
    db.verificationToken.update({ where: { id: record.id }, data: { usedAt: now } }),
    db.verificationToken.deleteMany({ where: { userId: record.userId, usedAt: null } }),
  ]);
  await sendWelcomeEmail(record.userId);
  return true;
}
