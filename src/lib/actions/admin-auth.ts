"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { ADMIN_COOKIE, ADMIN_MAX_MS, issueAdminToken } from "@/lib/admin/admin-cookie";
import { recordAudit } from "@/lib/admin/audit";
import { confirmSetup, verifySignIn, type VerifyResult } from "@/lib/admin/two-factor";
import { ADMIN_COPY } from "@/lib/copy/admin";

export type TwoFactorState = { error?: string; recoveryCodes?: string[] };

const T = ADMIN_COPY.twoFactor;

function errorFor(result: Extract<VerifyResult, { ok: false }>): string {
  if (result.reason === "locked" && result.lockedUntil) {
    return T.locked(Math.max(1, Math.ceil((result.lockedUntil.getTime() - Date.now()) / 60_000)));
  }
  return T.invalid;
}

async function setAdminCookie(userId: string) {
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, issueAdminToken(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: Math.floor(ADMIN_MAX_MS / 1000),
  });
}

export async function confirmTwoFactorAction(_prev: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const admin = await requireAdmin({ twoFactor: false });
  const result = await confirmSetup(admin.id, String(form.get("code") ?? ""));
  if (!result.ok) return { error: errorFor(result) };
  await setAdminCookie(admin.id);
  await recordAudit(admin, { action: "two_factor.enabled", targetType: "user", targetId: admin.id });
  return { recoveryCodes: result.recoveryCodes };
}

export async function verifyTwoFactorAction(_prev: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const admin = await requireAdmin({ twoFactor: false });
  const result = await verifySignIn(admin.id, String(form.get("code") ?? ""));
  if (!result.ok) {
    if (result.reason === "locked") await recordAudit(admin, { action: "two_factor.locked", targetType: "user", targetId: admin.id });
    return { error: errorFor(result) };
  }
  await setAdminCookie(admin.id);
  await recordAudit(admin, { action: "admin.sign_in", targetType: "user", targetId: admin.id });
  redirect("/admin");
}
