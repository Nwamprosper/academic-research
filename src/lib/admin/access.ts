import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ADMIN_COOKIE, readAdminToken } from "./admin-cookie";
import { can, roleFor, type AdminRole, type Permission } from "./permissions";

/** Comma-separated `ADMIN_EMAILS`, lower-cased; empty means nobody is an admin. */
export function adminEmails(): Set<string> {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && adminEmails().has(email!.trim().toLowerCase());
}

export type AdminUser = Awaited<ReturnType<typeof requireUser>> & { role: AdminRole };

/** Local development only: `ADMIN_SKIP_2FA=1` skips the authenticator step. Never honoured in production. */
function twoFactorSkipped(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ADMIN_SKIP_2FA === "1";
}

/** True when the admin has entered a correct authenticator code recently (12 hours, 30 minutes idle). */
export async function hasAdminSession(userId: string): Promise<boolean> {
  if (twoFactorSkipped()) return true;
  const totp = await db.adminTotp.findUnique({ where: { userId }, select: { enabledAt: true } });
  if (!totp?.enabledAt) return false;
  const jar = await cookies();
  return readAdminToken(jar.get(ADMIN_COOKIE)?.value, userId) !== null;
}

/**
 * The signed-in admin; anyone else gets a 404 so the admin area is not advertised. Admins without a
 * recent authenticator code are sent to the two-factor page first.
 */
export async function requireAdmin(opts: { twoFactor?: boolean; permission?: Permission } = {}): Promise<AdminUser> {
  const user = await requireUser();
  if (!user.emailVerified || !isAdminEmail(user.email)) notFound();
  const admin: AdminUser = { ...user, role: roleFor(user.email ?? "") };
  if (opts.twoFactor !== false && !(await hasAdminSession(user.id))) redirect("/admin-auth");
  if (opts.permission && !can(admin.role, opts.permission)) notFound();
  return admin;
}
