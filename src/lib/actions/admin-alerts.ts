"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { resolveAlert, runAlertChecks, snoozeAlert } from "@/lib/admin/alerts";
import { back, int, returnTo, text } from "@/lib/admin/form";
import { ADMIN_COPY } from "@/lib/copy/admin";

const L = ADMIN_COPY.alerts;

export async function resolveAlertAction(form: FormData) {
  const admin = await requireAdmin();
  const path = returnTo(form, "/admin/alerts");
  const ok = await resolveAlert(admin, text(form, "alertId"));
  revalidatePath("/admin", "layout");
  back(path, ok ? L.resolved : L.missing, !ok);
}

export async function snoozeAlertAction(form: FormData) {
  const admin = await requireAdmin();
  const path = returnTo(form, "/admin/alerts");
  const ok = await snoozeAlert(admin, text(form, "alertId"), int(form, "hours"));
  revalidatePath("/admin", "layout");
  back(path, ok ? L.snoozed : L.missing, !ok);
}

export async function runChecksAction(form: FormData) {
  await requireAdmin();
  const path = returnTo(form, "/admin/alerts");
  const { failed } = await runAlertChecks();
  revalidatePath("/admin", "layout");
  back(path, failed.length ? L.checkedWithErrors(failed.join(", ")) : L.checked, failed.length > 0);
}
