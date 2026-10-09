"use server";

import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { isDisposableEmail } from "@/lib/auth/disposable-domains";
import { sendVerificationLink } from "@/lib/auth/verification";
import { AUTH_COPY } from "@/lib/copy";
import { LEGAL_COPY } from "@/lib/copy/legal";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";
import { recordConsent, setMarketing } from "@/lib/legal/consent";
import { db } from "@/lib/db";
import { emailConfigured, sendPasswordResetEmail } from "@/lib/email";
import { formatName } from "@/lib/format-name";
import { isProviderConfigured } from "@/lib/oauth";
import { isOAuthProviderId } from "@/lib/oauth-providers";
import { attachReferralFromCookie } from "@/lib/referrals/cookie";
import { isRateLimited, takeRateHit } from "@/lib/security/rate-limit";
import { requestIpHash } from "@/lib/security/request";
import { createResetToken, hashToken } from "@/lib/tokens";
import type { FormState } from "./state";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

const ERR = AUTH_COPY.errors;

const email = z.string().trim().toLowerCase().email(ERR.email);
const password = z.string().min(8, ERR.passwordLength).max(128);

const registerSchema = z.object({
  name: z.string().trim().min(1, ERR.name).max(100),
  email,
  password,
});

function firstIssue(error: z.ZodError) {
  return error.issues[0]?.message ?? ERR.checkForm;
}

function safeCallback(value: FormDataEntryValue | null) {
  const path = typeof value === "string" ? value : "";
  return path.startsWith("/") && !path.startsWith("//") ? path : "/";
}

export async function socialSignInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const provider = formData.get("provider");
  if (!isOAuthProviderId(provider) || !isProviderConfigured(provider)) {
    return { error: ERR.providerUnavailable };
  }
  await signIn(provider, { redirectTo: safeCallback(formData.get("callbackUrl")) });
  return {};
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (formData.get("consent") !== "on") return { error: LEGAL_COPY.signup.required };
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  if (isDisposableEmail(parsed.data.email)) return { error: VERIFY_EMAIL_COPY.disposable };

  const existing = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return { error: ERR.emailTaken };
  if (!(await takeRateHit("register", await requestIpHash()))) return { error: ERR.tooManySignups };

  const user = await db.user.create({
    data: {
      name: formatName(parsed.data.name),
      email: parsed.data.email,
      passwordHash: await bcrypt.hash(parsed.data.password, 12),
    },
  });
  await recordConsent(user.id, "email_signup").catch((error) => console.error(JSON.stringify({ event: "consent.record_failed", error: error instanceof Error ? error.name : "UnknownError" })));
  if (formData.get("marketing") === "on") await setMarketing(user.id, true, "signup").catch(() => {});
  await attachReferralFromCookie(user.id).catch((error) => console.error(JSON.stringify({ event: "referral.attach_failed", error: error instanceof Error ? error.name : "UnknownError" })));
  // Sign-in continues even if the email fails; the app-shell banner offers "Resend link".
  await sendVerificationLink(user.id).catch((error) => console.error(error));

  await signIn("credentials", {
    email: parsed.data.email,
    password: parsed.data.password,
    redirectTo: "/",
  });
  return {};
}

/** Turns the Auth.js session cookie into a browser-session cookie (no Expires), for sign-ins without "Remember me". */
async function makeSessionCookieEphemeral() {
  const jar = await cookies();
  for (const cookie of jar.getAll()) {
    if (!/(^|\.)authjs\.session-token(\.\d+)?$/.test(cookie.name)) continue;
    jar.set(cookie.name, cookie.value, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: cookie.name.startsWith("__Secure-"),
    });
  }
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const remember = formData.get("remember") === "on";
  const destination = safeCallback(formData.get("callbackUrl"));
  const typed = email.safeParse(formData.get("email"));
  if ((typed.success && (await isRateLimited("loginEmail", typed.data))) || (await isRateLimited("loginIp", await requestIpHash()))) {
    return { error: ERR.tooManyAttempts };
  }
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      remember: String(remember),
      redirect: false,
    });
  } catch (error) {
    if (error instanceof AuthError) return { error: ERR.invalidCredentials };
    throw error;
  }
  if (!remember) await makeSessionCookieEphemeral();
  redirect(destination);
}

/** Clears the session cookie; the client then loads the sign-in page fresh (see `SignOutButton`). */
export async function logoutAction() {
  await signOut({ redirect: false });
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const generic: FormState = { message: ERR.resetSent };
  if (!(await takeRateHit("resetIp", await requestIpHash()))) return { error: ERR.tooManyResets };
  // Over the per-address limit the answer stays the generic one, so it reveals nothing about the account.
  if (!(await takeRateHit("resetEmail", parsed.data))) return generic;

  const user = await db.user.findUnique({ where: { email: parsed.data } });
  if (!user) return generic;

  const { token, tokenHash } = createResetToken();
  await db.passwordResetToken.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
  });

  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const resetUrl = `${appUrl}/reset-password?token=${token}`;

  if (emailConfigured()) {
    try {
      await sendPasswordResetEmail(parsed.data, resetUrl);
    } catch (error) {
      console.error(error);
      return { error: ERR.resetSendFailed };
    }
    return generic;
  }

  if (process.env.NODE_ENV === "production") {
    console.error("Password reset requested but RESEND_API_KEY / EMAIL_FROM are not set.");
    return generic;
  }

  console.info(`[dev] Password reset link for ${parsed.data}: ${resetUrl}`);
  return { ...generic, devResetUrl: resetUrl };
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = formData.get("token");
  if (typeof token !== "string" || !token) return { error: ERR.resetInvalid };

  const parsed = password.safeParse(formData.get("password"));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  if (formData.get("password") !== formData.get("confirmPassword")) {
    return { error: ERR.passwordMismatch };
  }

  const record = await db.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    return { error: ERR.resetExpired };
  }

  await db.$transaction([
    db.user.update({
      where: { id: record.userId },
      data: { passwordHash: await bcrypt.hash(parsed.data, 12) },
    }),
    db.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    db.passwordResetToken.deleteMany({ where: { userId: record.userId, usedAt: null } }),
  ]);

  redirect("/login?reset=1");
}
