"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { back, returnTo, text } from "@/lib/admin/form";
import { replyToTicket, setTicketPriority, setTicketStatus } from "@/lib/admin/support";
import { ADMIN_COPY } from "@/lib/copy/admin";

const S = ADMIN_COPY.support;

export async function replyTicketAction(form: FormData) {
  const admin = await requireAdmin({ permission: "support" });
  const path = returnTo(form, "/admin/support");
  const internal = form.get("internal") === "on";
  const result = await replyToTicket(admin, text(form, "ticketId"), text(form, "body", 5000), { internal, status: text(form, "status") || undefined });
  revalidatePath("/admin/support");
  if (!result.ok) back(path, S.errors[result.error], true);
  back(path, internal ? S.noted : result.emailed ? S.sentEmailed : S.sent);
}

export async function ticketStatusAction(form: FormData) {
  const admin = await requireAdmin({ permission: "support" });
  const path = returnTo(form, "/admin/support");
  const ok = await setTicketStatus(admin, text(form, "ticketId"), text(form, "status"));
  revalidatePath("/admin/support");
  back(path, ok ? S.statusSaved : S.errors.MISSING, !ok);
}

export async function ticketPriorityAction(form: FormData) {
  const admin = await requireAdmin({ permission: "support" });
  const path = returnTo(form, "/admin/support");
  const ok = await setTicketPriority(admin, text(form, "ticketId"), text(form, "priority"));
  revalidatePath("/admin/support");
  back(path, ok ? S.statusSaved : S.errors.MISSING, !ok);
}
