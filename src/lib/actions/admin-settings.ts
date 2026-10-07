"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { ADMIN_COOKIE } from "@/lib/admin/admin-cookie";
import { recordAudit } from "@/lib/admin/audit";
import { back, returnTo, text } from "@/lib/admin/form";
import { regenerateRecoveryCodes } from "@/lib/admin/two-factor";
import { clearBannerCache } from "@/lib/banner";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";

const S = ADMIN_COPY.settings;
const TONES = ["info", "warning", "critical"];

export async function publishBannerAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const path = returnTo(form, "/admin/settings");
  const message = text(form, "message", 280);
  const tone = TONES.includes(text(form, "tone")) ? text(form, "tone") : "info";
  const endsRaw = text(form, "endsAt");
  const endsAt = endsRaw ? new Date(`${endsRaw}:00+01:00`) : null;
  if (message.length < 5) back(path, S.bannerTooShort, true);
  const banner = await db.siteBanner.create({ data: { message, tone, endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null } });
  await recordAudit(admin, { action: "banner.publish", targetType: "banner", targetId: banner.id, after: { message, tone, endsAt } });
  clearBannerCache();
  revalidatePath("/", "layout");
  back(path, S.bannerPublished);
}

export async function endBannerAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const path = returnTo(form, "/admin/settings");
  const id = text(form, "id");
  await db.siteBanner.updateMany({ where: { id, active: true }, data: { active: false, endsAt: new Date() } });
  await recordAudit(admin, { action: "banner.end", targetType: "banner", targetId: id });
  clearBannerCache();
  revalidatePath("/", "layout");
  back(path, S.bannerEnded);
}

export async function regenerateRecoveryAction(): Promise<{ codes?: string[] }> {
  const admin = await requireAdmin();
  const codes = await regenerateRecoveryCodes(admin.id);
  await recordAudit(admin, { action: "two_factor.recovery_regenerated", targetType: "user", targetId: admin.id });
  return { codes };
}

export async function adminSignOutAction() {
  const admin = await requireAdmin({ twoFactor: false });
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  await recordAudit(admin, { action: "admin.sign_out", targetType: "user", targetId: admin.id });
  redirect("/");
}
