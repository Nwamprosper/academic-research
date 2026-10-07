"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isEnabled } from "@/lib/flags";
import { voteArticle } from "@/lib/help/service";
import { getCurrentUser } from "@/lib/session";
import { addUserMessage, createTicket } from "@/lib/support/tickets";
import { isCategory } from "@/lib/support/sla";
import { blobConfigured, writeBlob } from "@/lib/uploads/blob";

const VOTED = "ar_help_voted";
const MAX_FILES = 3;
const MAX_BYTES = 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const DAY_MS = 86_400_000;

/** "Was this helpful?": one vote per article per browser. */
export async function voteArticleAction(form: FormData) {
  const slug = String(form.get("slug") ?? "").slice(0, 80);
  const helpful = form.get("helpful") === "yes";
  const store = await cookies();
  const voted = (store.get(VOTED)?.value ?? "").split(",").filter(Boolean);
  if (slug && !voted.includes(slug)) {
    await voteArticle(slug, helpful);
    store.set(VOTED, [...voted, slug].slice(-60).join(","), { path: "/help", maxAge: 365 * 86_400, sameSite: "lax", httpOnly: true });
  }
  redirect(`/help/guides/${encodeURIComponent(slug)}?voted=1`);
}

function backTo(error?: string): never {
  redirect(error ? `/help/contact?error=${error}` : "/help/contact?sent=1");
}

/** The Help Centre contact form. Signed-in users get their account context attached automatically. */
export async function createTicketAction(form: FormData) {
  if (!(await isEnabled("supportDesk"))) backTo("PAUSED");
  const user = await getCurrentUser();
  const category = String(form.get("category") ?? "");
  const subject = String(form.get("subject") ?? "").trim().slice(0, 160);
  const body = String(form.get("body") ?? "").trim().slice(0, 5000);
  const orderReference = String(form.get("orderReference") ?? "").trim().slice(0, 80);
  const contactEmail = user?.email ?? String(form.get("email") ?? "").trim().toLowerCase();
  if (!isCategory(category) || !subject || !body) backTo("MISSING");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail ?? "")) backTo("EMAIL");

  const since = new Date(Date.now() - DAY_MS);
  const recent = await db.supportTicket.count({ where: user ? { userId: user.id, createdAt: { gt: since } } : { contactEmail, createdAt: { gt: since } } });
  if (recent >= (user ? 5 : 3)) backTo("LIMIT");

  const files = form.getAll("attachments").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES || files.some((f) => f.size > MAX_BYTES || !IMAGE_TYPES[f.type])) backTo("FILES");
  const attachments: string[] = [];
  if (files.length && blobConfigured()) {
    const folder = `support/${randomUUID()}`;
    for (const [i, f] of files.entries()) {
      const path = `${folder}/${i + 1}.${IMAGE_TYPES[f.type]}`;
      await writeBlob(path, new Uint8Array(await f.arrayBuffer()), f.type);
      attachments.push(path);
    }
  }

  await createTicket({ userId: user?.id ?? null, contactEmail, category, subject, body, orderReference: orderReference || null, attachments });
  revalidatePath("/help/contact");
  backTo();
}

export async function followUpTicketAction(form: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?callbackUrl=/help/contact");
  await addUserMessage(user.id, String(form.get("ticketId") ?? ""), String(form.get("body") ?? ""));
  revalidatePath("/help/contact");
  redirect("/help/contact?followed=1");
}
