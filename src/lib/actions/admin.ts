"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { back, returnTo, text } from "@/lib/admin/form";
import { cancelConfigChange, reviewGroup, setActionCost, setFeedbackSetting, setFlag, setPackage, setPricingRule, type ConfigEditResult, type EditOptions } from "@/lib/admin/service";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { parseHandlesText, parseReviewSitesText, parseTemplatesText, PROMPT_RULES_DEFAULTS } from "@/lib/feedback/config-schema";

const M = ADMIN_COPY.messages;
const E = ADMIN_COPY.errors;

export async function reviewGroupAction(form: FormData) {
  const admin = await requireAdmin({ permission: "groups" });
  const path = returnTo(form, "/admin/groups");
  const approve = text(form, "decision") === "approve";
  const done = await reviewGroup(text(form, "groupId"), approve, admin, text(form, "reason", 300) || undefined);
  revalidatePath("/admin/groups");
  back(path, done ? (approve ? M.approved : M.rejected) : M.reviewMissing, !done);
}

/** "1, 2" → [1, 2]; "true"/"false" → booleans; "" → null; numbers otherwise. */
function parseRuleValue(raw: string): unknown {
  const value = raw.trim();
  if (value === "") return null;
  if (value === "true" || value === "false") return value === "true";
  if (value.includes(",")) return value.split(",").map((v) => Number(v.trim()));
  const n = Number(value);
  return Number.isNaN(n) ? value : n;
}

/** `effectiveAt` from a datetime-local field, read as Lagos time (WAT, UTC+1). */
function editOptions(form: FormData): EditOptions {
  const raw = text(form, "effectiveAt");
  const effectiveAt = raw ? new Date(`${raw}:00+01:00`) : null;
  return { effectiveAt: effectiveAt && !Number.isNaN(effectiveAt.getTime()) ? effectiveAt : null, reason: text(form, "reason", 300) || undefined };
}

function done(path: string, result: ConfigEditResult): never {
  revalidatePath("/admin/config");
  revalidatePath("/admin/settings");
  if (!result.ok) back(path, E[result.error], true);
  back(path, result.scheduled ? M.scheduled : M.saved);
}

export async function setPricingRuleAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  done(returnTo(form, "/admin/config"), await setPricingRule(text(form, "key"), parseRuleValue(text(form, "value")), admin, editOptions(form)));
}

export async function setPackageAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const result = await setPackage(
    text(form, "id"),
    { priceMinor: Math.round(Number(text(form, "priceMajor")) * 100), coins: Number(text(form, "coins")), active: form.get("active") === "on" },
    admin,
    editOptions(form),
  );
  done(returnTo(form, "/admin/config"), result);
}

export async function setActionCostAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  done(returnTo(form, "/admin/config"), await setActionCost(text(form, "action"), Number(text(form, "coins")), admin, editOptions(form)));
}

export async function setFlagAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  done(returnTo(form, "/admin/settings"), await setFlag(text(form, "key"), text(form, "enabled") === "true", admin));
}

/** Settings → Feedback and sharing: one form per setting (`key`), validated by the setting's schema. */
export async function setFeedbackSettingAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const key = text(form, "key");
  let value: unknown;
  if (key === "promptRules") {
    const rules: Record<string, unknown> = {};
    for (const field of Object.keys(PROMPT_RULES_DEFAULTS)) {
      rules[field] = field === "enabled" ? form.get(field) === "on" : Number(text(form, field));
    }
    value = rules;
  } else if (key === "socialHandles") {
    value = parseHandlesText(text(form, "value", 4000));
  } else if (key === "captionTemplates") {
    value = parseTemplatesText(text(form, "value", 8000));
  } else if (key === "reviewSites") {
    value = parseReviewSitesText(text(form, "value", 2000));
  } else if (key === "supportHours") {
    value = {
      days: form.getAll("days").map((d) => Number(d)),
      openHour: Number(text(form, "openHour")),
      closeHour: Number(text(form, "closeHour")),
    };
  }
  done(returnTo(form, "/admin/settings"), await setFeedbackSetting(key, value, admin, { reason: text(form, "reason", 300) || undefined }));
}

export async function cancelConfigChangeAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const ok = await cancelConfigChange(admin, text(form, "id"));
  revalidatePath("/admin/config");
  back(returnTo(form, "/admin/config"), ok ? M.cancelled : E.UNKNOWN, !ok);
}
