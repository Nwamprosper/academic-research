"use server";

import { revalidatePath } from "next/cache";
import { isPlanId } from "@/lib/billing/config";
import { resetWalletForDev } from "@/lib/billing/gate";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

function devOnly() {
  if (process.env.NODE_ENV === "production") throw new Error("Not available in production");
}

/** Development only: switch the signed-in user's plan to test limits before payments exist. */
export async function devSetPlanAction(formData: FormData): Promise<void> {
  devOnly();
  const user = await requireUser();
  const plan = formData.get("plan");
  if (!isPlanId(plan)) return;
  await db.user.update({ where: { id: user.id }, data: { plan, planStatus: "active" } });
  revalidatePath("/", "layout");
}

/** Development only: restore the plan's starting coins and the free document. */
export async function devResetCoinsAction(): Promise<void> {
  devOnly();
  const user = await requireUser();
  await resetWalletForDev(user.id);
  revalidatePath("/", "layout");
}
