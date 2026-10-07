"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { back, returnTo, text } from "@/lib/admin/form";
import { adminRefund, recheckPayment, refulfil, sendRenewalReminder } from "@/lib/admin/orders";
import { ADMIN_COPY } from "@/lib/copy/admin";

const O = ADMIN_COPY.orders;

export async function recheckPaymentAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  const path = returnTo(form, "/admin/orders?tab=reconcile");
  const status = await recheckPayment(admin, text(form, "paymentId"));
  revalidatePath("/admin/orders");
  back(path, O.recheckResult(status), status === "not_found" || status === "unavailable");
}

export async function refulfilAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  const path = returnTo(form, "/admin/orders?tab=reconcile");
  const ok = await refulfil(admin, text(form, "orderId"), text(form, "reason", 300));
  revalidatePath("/admin/orders");
  back(path, ok ? O.refulfilled : O.alreadyFulfilled, !ok);
}

export async function adminRefundAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  const path = returnTo(form, "/admin/orders");
  const reason = text(form, "reason", 300);
  if (reason.length < 3) back(path, ADMIN_COPY.errors.NOTE, true);
  const result = await adminRefund(admin, text(form, "orderId"), reason);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/refunds");
  if (!result.ok) back(path, ADMIN_COPY.errors[result.error] ?? ADMIN_COPY.errors.NOT_FOUND, true);
  back(path, ADMIN_COPY.messages.refunded(result.coinsRemoved));
}

export async function renewalReminderAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  const path = returnTo(form, "/admin/orders?tab=plans");
  const ok = await sendRenewalReminder(admin, text(form, "subscriptionId"));
  back(path, ok ? O.reminderSent : O.reminderFailed, !ok);
}
