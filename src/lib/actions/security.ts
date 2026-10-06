"use server";

import { revalidatePath } from "next/cache";
import { signOut } from "@/auth";
import { revokeDevice, signOutEverywhere } from "@/lib/security/devices";
import { requireUser } from "@/lib/session";

/** Ends every session, including this one; the next spend waits for a fresh email confirmation. */
export async function signOutEverywhereAction(): Promise<void> {
  const user = await requireUser();
  await signOutEverywhere(user.id);
  await signOut({ redirectTo: "/login" });
}

export async function revokeDeviceAction(id: string): Promise<void> {
  const user = await requireUser();
  await revokeDevice(user.id, String(id));
  revalidatePath("/account");
}
