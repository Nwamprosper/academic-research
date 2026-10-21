import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ADMIN_COOKIE, readAdminToken } from "./admin-cookie";
import { can, roleFor, STAFF_ROLES, type AdminRole, type Permission } from "./permissions";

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

/** The admin role for a verified email: owner/env roles for ADMIN_EMAILS, else an active invited-staff row, else null. */
export async function adminRoleFor(email: string | null | undefined): Promise<AdminRole | null> {
  if (!email) return null;
  if (isAdminEmail(email)) return roleFor(email);
  const staff = await db.adminStaff.findUnique({ where: { email: email.trim().toLowerCase() }, select: { role: true, revokedAt: true } });
  if (!staff || staff.revokedAt) return null;
  return (STAFF_ROLES as readonly string[]).includes(staff.role) ? (staff.role as AdminRole) : "viewer";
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
  const role = user.emailVerified ? await adminRoleFor(user.email) : null;
  if (!role) notFound();
  const admin: AdminUser = { ...user, role };
  if (opts.twoFactor !== false && !(await hasAdminSession(user.id))) redirect("/admin-auth");
  if (opts.permission && !can(admin.role, opts.permission)) notFound();
  return admin;
}
