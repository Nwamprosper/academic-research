import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";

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

/** The signed-in admin; anyone else gets a 404 so the admin area is not advertised. */
export async function requireAdmin() {
  const user = await requireUser();
  if (!user.emailVerified || !isAdminEmail(user.email)) notFound();
  return user;
}
