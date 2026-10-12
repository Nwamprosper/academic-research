"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { back, returnTo, text } from "@/lib/admin/form";
import { WITHDRAW_COPY } from "@/lib/copy/withdrawals";
import { approveWithdrawal, markWithdrawalPaid, rejectWithdrawal } from "@/lib/withdrawals/service";

const A = WITHDRAW_COPY.admin;

type Outcome = { ok: true } | { ok: false; error: string };

function finish(path: string, result: Outcome, message: string): never {
  revalidatePath("/admin/withdrawals");
  revalidatePath("/account/wallet");
  if (!result.ok) back(path, A.errors[result.error] ?? A.errors.NOT_FOUND, true);
  return back(path, message);
}

export async function approveWithdrawalAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  finish(returnTo(form, "/admin/withdrawals"), await approveWithdrawal(admin, text(form, "id")), A.messages.approved);
}

export async function rejectWithdrawalAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  finish(returnTo(form, "/admin/withdrawals"), await rejectWithdrawal(admin, text(form, "id"), text(form, "reason", 300)), A.messages.rejected);
}

export async function markWithdrawalPaidAction(form: FormData) {
  const admin = await requireAdmin({ permission: "money" });
  finish(returnTo(form, "/admin/withdrawals"), await markWithdrawalPaid(admin, text(form, "id"), text(form, "reference", 80) || null), A.messages.paid);
}
