"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { back, int, returnTo, text } from "@/lib/admin/form";
import { auditReveal, createTestAccount, eraseUser, grantGoodwill, resendVerification, resetSessions, restoreUser, suspendUser } from "@/lib/admin/users";
import { ADMIN_COPY } from "@/lib/copy/admin";

const U = ADMIN_COPY.users;

export async function goodwillAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  const path = returnTo(form, "/admin/users");
  const result = await grantGoodwill(admin, text(form, "userId"), int(form, "coins"), text(form, "reason", 300), form.get("confirmLarge") === "on");
  revalidatePath("/admin/users");
  if (!result.ok) back(path, U.errors[result.error], true);
  back(path, U.goodwillDone(result.coins));
}

export async function createTestAccountAction(form: FormData) {
  const admin = await requireAdmin({ permission: "users" });
  const path = returnTo(form, "/admin/users");
  const result = await createTestAccount(admin, { email: text(form, "email", 200), name: text(form, "name", 60), password: text(form, "password", 200) });
  revalidatePath("/admin/users");
  if (!result.ok) back(path, U.errors[result.error], true);
  back(path, U.testAccountDone(result.email));
}

export async function suspendAction(form: FormData) {
  const admin = await requireAdmin({ permission: "users" });
  const path = returnTo(form, "/admin/users");
  const ok = await suspendUser(admin, text(form, "userId"), text(form, "reason", 300));
  revalidatePath("/admin/users");
  back(path, ok ? U.suspended : U.errors.SUSPEND, !ok);
}

export async function restoreAction(form: FormData) {
  const admin = await requireAdmin({ permission: "users" });
  const path = returnTo(form, "/admin/users");
  const ok = await restoreUser(admin, text(form, "userId"), text(form, "reason", 300));
  revalidatePath("/admin/users");
  back(path, ok ? U.restored : U.errors.RESTORE, !ok);
}

export async function eraseUserAction(form: FormData) {
  const admin = await requireAdmin({ permission: "users" });
  const ok = await eraseUser(admin, text(form, "userId"), text(form, "reason", 300));
  revalidatePath("/admin/users");
  back("/admin/users", ok ? U.erased : U.errors.ERASE, !ok);
}

export async function resetSessionsAction(form: FormData) {
  const admin = await requireAdmin({ permission: "users" });
  const path = returnTo(form, "/admin/users");
  await resetSessions(admin, text(form, "userId"), text(form, "reason", 300));
  back(path, U.sessionsReset);
}

export async function revealAction(form: FormData) {
  const admin = await requireAdmin({ permission: "unmask" });
  const userId = text(form, "userId");
  const token = await auditReveal(admin, "user", userId);
  redirect(`/admin/users?open=${encodeURIComponent(userId)}&reveal=${token}`);
}

export async function resendVerificationAdminAction(form: FormData) {
  const admin = await requireAdmin({ permission: "users" });
  const path = returnTo(form, "/admin/users");
  const ok = await resendVerification(admin, text(form, "userId"));
  back(path, ok ? U.verificationSent : U.errors.VERIFY, !ok);
}
