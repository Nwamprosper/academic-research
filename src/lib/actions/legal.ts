"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { LEGAL_COPY } from "@/lib/copy/legal";
import { db } from "@/lib/db";
import { setQuietMode } from "@/lib/feedback/prompt-state";
import { recordConsent, setMarketing, userAcceptance } from "@/lib/legal/consent";
import { getCurrentUser, requireUser } from "@/lib/session";
import { createTicket } from "@/lib/support/tickets";

const A = LEGAL_COPY.account;

/** The acceptance gate: records consent to every pending document version. */
export async function acceptLegalAction(): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false };
  try {
    const state = await userAcceptance(user.id);
    if (state.pending.length) await recordConsent(user.id, state.reaccept ? "reaccept" : "google");
  } catch (error) {
    console.error(JSON.stringify({ event: "consent.accept_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return { ok: false };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Account page: marketing emails on or off, effective immediately. */
export async function marketingAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const optIn = formData.get("optIn") === "1";
  await setMarketing(user.id, optIn, "account");
  redirect(`/account?privacy=${optIn ? "in" : "out"}#privacy`);
}

/** Account page: Quiet mode on or off (no rating or share prompts), effective immediately. */
export async function quietModeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const on = formData.get("on") === "1";
  await setQuietMode(user.id, on);
  redirect(`/account?quiet=${on ? "on" : "off"}#prompts`);
}

/** Account page: opens a data-request ticket. The owner deletes the account from the user drawer. */
export async function requestDeletionAction(): Promise<void> {
  const user = await requireUser();
  const open = await db.supportTicket.findFirst({
    where: { userId: user.id, category: "data_request", status: { not: "resolved" }, subject: A.deletionSubject },
    select: { id: true },
  });
  if (open) redirect("/account?deletion=open#privacy");
  await createTicket({ userId: user.id, contactEmail: user.email, category: "data_request", subject: A.deletionSubject, body: A.deletionMessage, priority: "high" });
  redirect("/account?deletion=sent#privacy");
}
