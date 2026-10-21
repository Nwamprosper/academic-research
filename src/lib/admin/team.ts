import "server-only";
import { db } from "@/lib/db";
import { emailConfigured, sendPlainEmail } from "@/lib/email";
import { recordAudit } from "./audit";
import { isAdminEmail } from "./access";
import { STAFF_ROLES } from "./permissions";

export type TeamError = "EMAIL" | "ROLE" | "OWNER" | "EXISTS" | "MISSING";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Actor = { id: string; email?: string | null };

function validRole(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/** Invites (or re-activates) staff by email. They sign in with their own verified account; the notice is best effort. */
export async function inviteStaff(admin: Actor, rawEmail: string, role: string): Promise<{ ok: true } | { ok: false; error: TeamError }> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, error: "EMAIL" };
  if (!validRole(role)) return { ok: false, error: "ROLE" };
  if (isAdminEmail(email)) return { ok: false, error: "OWNER" };
  const existing = await db.adminStaff.findUnique({ where: { email } });
  if (existing && !existing.revokedAt) return { ok: false, error: "EXISTS" };
  await db.adminStaff.upsert({
    where: { email },
    create: { email, role, invitedById: admin.id },
    update: { role, invitedById: admin.id, revokedAt: null },
  });
  await recordAudit(admin, { action: "team.invite", targetType: "admin_staff", targetId: email, after: { role } });
  if (emailConfigured()) {
    const base = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
    await sendPlainEmail(email, "You have been invited to the Libresci admin team", `You can now open the admin area with the role "${role}".\n\nSign in (or create an account) with this email address, verify it, then go to ${base}/admin. You will set up your own authenticator app on first use.`).catch(() => undefined);
  }
  return { ok: true };
}

export async function changeStaffRole(admin: Actor, email: string, role: string): Promise<{ ok: true } | { ok: false; error: TeamError }> {
  if (!validRole(role)) return { ok: false, error: "ROLE" };
  const row = await db.adminStaff.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!row || row.revokedAt) return { ok: false, error: "MISSING" };
  await db.adminStaff.update({ where: { id: row.id }, data: { role } });
  await recordAudit(admin, { action: "team.role", targetType: "admin_staff", targetId: row.email, before: { role: row.role }, after: { role } });
  return { ok: true };
}

/** Revokes access at once (the next request fails the role check) and removes their authenticator enrolment. */
export async function revokeStaff(admin: Actor, email: string): Promise<{ ok: true } | { ok: false; error: TeamError }> {
  const row = await db.adminStaff.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!row || row.revokedAt) return { ok: false, error: "MISSING" };
  await db.adminStaff.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  const user = await db.user.findFirst({ where: { email: { equals: row.email, mode: "insensitive" } }, select: { id: true } });
  if (user) await db.adminTotp.deleteMany({ where: { userId: user.id } });
  await recordAudit(admin, { action: "team.revoke", targetType: "admin_staff", targetId: row.email, before: { role: row.role } });
  return { ok: true };
}
