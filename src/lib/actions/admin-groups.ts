"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { back, int, returnTo, text } from "@/lib/admin/form";
import { extendGroup, holdGroup, recheckGroup } from "@/lib/admin/groups";
import { ADMIN_COPY } from "@/lib/copy/admin";

const G = ADMIN_COPY.groups;

export async function holdGroupAction(form: FormData) {
  const admin = await requireAdmin({ permission: "groups" });
  const path = returnTo(form, "/admin/groups");
  const ok = await holdGroup(admin, text(form, "groupId"), text(form, "reason", 300));
  revalidatePath("/admin/groups");
  back(path, ok ? G.held : G.errors.hold, !ok);
}

export async function extendGroupAction(form: FormData) {
  const admin = await requireAdmin({ permission: "groups" });
  const path = returnTo(form, "/admin/groups");
  const ok = await extendGroup(admin, text(form, "groupId"), int(form, "hours"), text(form, "reason", 300));
  revalidatePath("/admin/groups");
  back(path, ok ? G.extended : G.errors.extend, !ok);
}

export async function recheckGroupAction(form: FormData) {
  await requireAdmin({ permission: "groups" });
  const path = returnTo(form, "/admin/groups");
  await recheckGroup(text(form, "groupId"));
  revalidatePath("/admin/groups");
  back(path, G.rechecked);
}
