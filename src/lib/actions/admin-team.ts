"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { back, text } from "@/lib/admin/form";
import { changeStaffRole, inviteStaff, revokeStaff, type TeamError } from "@/lib/admin/team";

const PATH = "/admin/team";
const MESSAGES: Record<TeamError, string> = {
  EMAIL: "Enter a valid email address.",
  ROLE: "Choose a valid role.",
  OWNER: "That email already belongs to the Super Admin.",
  EXISTS: "That person is already on the team.",
  MISSING: "That team member was not found.",
};

export async function inviteStaffAction(form: FormData) {
  const admin = await requireAdmin({ permission: "team" });
  const result = await inviteStaff(admin, text(form, "email", 254), text(form, "role", 20));
  revalidatePath(PATH);
  back(PATH, result.ok ? "Invitation saved. They can sign in with that email." : MESSAGES[result.error], !result.ok);
}

export async function changeStaffRoleAction(form: FormData) {
  const admin = await requireAdmin({ permission: "team" });
  const result = await changeStaffRole(admin, text(form, "email", 254), text(form, "role", 20));
  revalidatePath(PATH);
  back(PATH, result.ok ? "Role updated." : MESSAGES[result.error], !result.ok);
}

export async function revokeStaffAction(form: FormData) {
  const admin = await requireAdmin({ permission: "team" });
  const result = await revokeStaff(admin, text(form, "email", 254));
  revalidatePath(PATH);
  back(PATH, result.ok ? "Access revoked." : MESSAGES[result.error], !result.ok);
}
