"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { reviewGroup, setActionCost, setPackage, setPricingRule } from "@/lib/admin/service";
import { refundOrder } from "@/lib/billing/refunds";
import { ADMIN_COPY } from "@/lib/copy/admin";

const M = ADMIN_COPY.messages;
const E = ADMIN_COPY.errors;

function back(path: string, message: string, error = false): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}${error ? "error" : "msg"}=${encodeURIComponent(message)}`);
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function reviewGroupAction(form: FormData) {
  const admin = await requireAdmin();
  const approve = text(form, "decision") === "approve";
  const done = await reviewGroup(text(form, "groupId"), approve, admin.id);
  revalidatePath("/admin/groups");
  back("/admin/groups", done ? (approve ? M.approved : M.rejected) : M.reviewMissing, !done);
}

export async function refundOrderAction(form: FormData) {
  const admin = await requireAdmin();
  const q = text(form, "q");
  const path = `/admin/ledger?q=${encodeURIComponent(q)}`;
  const note = text(form, "note").slice(0, 80);
  if (!note) back(path, E.NOTE, true);
  const result = await refundOrder(text(form, "orderId"), `admin:${admin.id}:${note}`);
  revalidatePath("/admin/ledger");
  if (!result.ok) back(path, E[result.error] ?? E.NOT_FOUND, true);
  back(path, M.refunded(result.coinsRemoved));
}

/** "1, 2" → [1, 2]; "true"/"false" → booleans; "" → null; numbers otherwise. */
function parseRuleValue(raw: string): unknown {
  const value = raw.trim();
  if (value === "") return null;
  if (value === "true" || value === "false") return value === "true";
  if (value.includes(",")) return value.split(",").map((v) => Number(v.trim()));
  return Number(value);
}

export async function setPricingRuleAction(form: FormData) {
  const admin = await requireAdmin();
  const result = await setPricingRule(text(form, "key"), parseRuleValue(text(form, "value")), admin.id);
  revalidatePath("/admin/config");
  back("/admin/config", result.ok ? M.saved : E[result.error], !result.ok);
}

export async function setPackageAction(form: FormData) {
  const admin = await requireAdmin();
  const result = await setPackage(
    text(form, "id"),
    { priceMinor: Number(text(form, "priceMinor")), coins: Number(text(form, "coins")), active: form.get("active") === "on" },
    admin.id,
  );
  revalidatePath("/admin/config");
  back("/admin/config", result.ok ? M.saved : E[result.error], !result.ok);
}

export async function setActionCostAction(form: FormData) {
  const admin = await requireAdmin();
  const result = await setActionCost(text(form, "action"), Number(text(form, "coins")), admin.id);
  revalidatePath("/admin/config");
  back("/admin/config", result.ok ? M.saved : E[result.error], !result.ok);
}
