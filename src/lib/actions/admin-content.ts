"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/access";
import { deleteFaq, publishLegal, retireLegal, saveArticle, saveFaq, saveLegal } from "@/lib/admin/content";
import { back, int, returnTo, text } from "@/lib/admin/form";
import { formatResetDate } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";

const K = ADMIN_COPY.content;
const BASE = "/admin/content";

export async function saveLegalAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const result = await saveLegal(admin, {
    id: text(form, "id") || undefined,
    type: text(form, "type"),
    version: text(form, "version", 20),
    summary: text(form, "summary", 1000),
    body: text(form, "body", 100_000),
    changeLog: text(form, "changeLog", 2000),
    material: form.get("material") === "on",
    effectiveAt: new Date(text(form, "effectiveAt")),
  });
  if (!result.ok) back(returnTo(form, `${BASE}?tab=legal`), K.legalErrors[result.error], true);
  back(`${BASE}?tab=legal&open=${result.id}`, K.legalSaved);
}

export async function publishLegalAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const result = await publishLegal(admin, text(form, "id"), text(form, "reason", 300));
  revalidatePath("/", "layout");
  if (!result.ok) back(`${BASE}?tab=legal`, result.error === "NOTICE" ? K.legalNotice(formatResetDate(result.earliest.toISOString())) : K.legalErrors.LOCKED, true);
  back(`${BASE}?tab=legal`, result.status === "scheduled" ? K.scheduled : K.published);
}

export async function retireLegalAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const ok = await retireLegal(admin, text(form, "id"), text(form, "reason", 300));
  back(`${BASE}?tab=legal`, ok ? K.retired : K.legalErrors.LOCKED, !ok);
}

export async function saveArticleAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const result = await saveArticle(admin, {
    id: text(form, "id") || undefined,
    slug: text(form, "slug", 80),
    category: text(form, "category", 40),
    title: text(form, "title", 160),
    answer: text(form, "answer", 400),
    body: text(form, "body", 20_000),
    related: text(form, "related", 500)
      .split(/[\s,]+/)
      .filter(Boolean),
    published: form.get("published") === "on",
  });
  revalidatePath("/help", "layout");
  if (!result.ok) back(returnTo(form, `${BASE}?tab=articles`), K.articleErrors[result.error], true);
  back(`${BASE}?tab=articles&open=${result.id}`, K.articleSaved);
}

export async function saveFaqAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  const ok = await saveFaq(admin, {
    id: text(form, "id") || undefined,
    question: text(form, "question", 300),
    answer: text(form, "answer", 2000),
    sort: int(form, "sort"),
    status: text(form, "status"),
  });
  revalidatePath("/help", "layout");
  back(`${BASE}?tab=faq`, ok ? K.faqSaved : K.faqInvalid, !ok);
}

export async function deleteFaqAction(form: FormData) {
  const admin = await requireAdmin({ permission: "settings" });
  await deleteFaq(admin, text(form, "id"));
  revalidatePath("/help", "layout");
  back(`${BASE}?tab=faq`, K.faqDeleted);
}
