"use server";

import { revalidatePath } from "next/cache";
import { getPackage } from "@/lib/billing/config";
import { creditCoins, lockWallet, resetWalletForDev, addCoinsForDev } from "@/lib/billing/gate";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

function devOnly() {
  if (process.env.NODE_ENV === "production") throw new Error("Not available in production");
}

/** Development only: grant a package (entitlement, coins and the paid tier) without a payment. */
export async function devGrantPackageAction(formData: FormData): Promise<void> {
  devOnly();
  const user = await requireUser();
  const pkg = await getPackage(String(formData.get("package") ?? ""));
  if (!pkg || pkg.kind === "topup") return;
  await db.$transaction(async (tx) => {
    await lockWallet(tx, user.id);
    const entitlement = await tx.entitlement.create({
      data: { userId: user.id, type: pkg.kind === "subscription" ? "subscription" : "package", packageId: pkg.id, coinsGranted: pkg.coins, status: "active" },
    });
    await creditCoins(tx, user.id, pkg.coins, { action: "purchase", reason: "purchase", entitlementId: entitlement.id, note: `dev:${pkg.id}` });
    await tx.user.update({ where: { id: user.id }, data: { plan: "paid", planStatus: "active", lapsedAt: null, graceUntil: null } });
  });
  revalidatePath("/", "layout");
}

/** Development only: add coins with a ledger row. */
export async function devAddCoinsAction(formData: FormData): Promise<void> {
  devOnly();
  const user = await requireUser();
  const coins = Math.min(100_000, Math.max(1, Math.round(Number(formData.get("coins") ?? 0))));
  if (!Number.isFinite(coins)) return;
  await addCoinsForDev(user.id, coins);
  revalidatePath("/", "layout");
}

/** Development only: back to Free with the free coins and the free document restored. */
export async function devResetCoinsAction(): Promise<void> {
  devOnly();
  const user = await requireUser();
  await db.entitlement.updateMany({ where: { userId: user.id, status: "active" }, data: { status: "expired" } });
  await db.user.update({ where: { id: user.id }, data: { plan: "free", planStatus: "active", planRenewsAt: null } });
  await resetWalletForDev(user.id);
  revalidatePath("/", "layout");
}
