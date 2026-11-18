import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";
import { BILLING_COPY } from "@/lib/copy/billing";
import { db } from "@/lib/db";
import { firstName } from "@/lib/welcome";

export type EmailType = "welcome" | "start-work" | "payment-thanks";

const TEMPLATE_DIR = path.join(process.cwd(), "src", "app", "(auth)", "verify-email");

const SUBJECTS: Record<EmailType, string> = {
  welcome: "Welcome to Libresci",
  "start-work": "Ready to start your first project?",
  "payment-thanks": "Your Libresci payment receipt",
};

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const fill = (template: string, vars: Record<string, string>, escape: boolean) =>
  template.replace(/{{(\w+)}}/g, (match, key: string) => (key in vars ? (escape ? escapeHtml(vars[key]) : vars[key]) : match));

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Fills the template's {{vars}} (HTML-escaped in the HTML part) and sends both parts through Resend. */
export async function sendTemplate(template: EmailType, to: string, vars: Record<string, string>): Promise<void> {
  const from = process.env.EMAIL_FROM?.trim();
  if (!process.env.RESEND_API_KEY || !from) throw new Error("RESEND_API_KEY / EMAIL_FROM are not set");
  const subject = SUBJECTS[template];
  const all = { subject, startUrl: appUrl(), logoUrl: process.env.EMAIL_LOGO_URL ?? `${appUrl()}/brand/logo-email.png`, ...vars };
  const [html, text] = await Promise.all(
    (["html", "txt"] as const).map((ext) => readFile(path.join(TEMPLATE_DIR, `${template}.${ext}`), "utf8")),
  );
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from,
    to,
    subject,
    html: fill(html, all, true),
    text: fill(text, all, false),
  });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

/**
 * Sends a lifecycle email once per (user, type, dedupeKey). The `email_events` row is claimed first; if the
 * send fails the claim is released so a later attempt can retry. Never throws: an email must not break a request.
 */
export async function sendEmailOnce(input: { userId: string; type: EmailType; dedupeKey?: string; vars?: Record<string, string> }): Promise<void> {
  const { userId, type } = input;
  const dedupeKey = input.dedupeKey ?? type;
  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, name: true } });
    if (!user?.email) return;
    try {
      await db.emailEvent.create({ data: { userId, type, dedupeKey } });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") return;
      throw error;
    }
    try {
      await sendTemplate(type, user.email, { firstName: firstName(user.name) ?? "there", ...input.vars });
    } catch (error) {
      await db.emailEvent.deleteMany({ where: { userId, type, dedupeKey } }).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "email.failed", type, error: error instanceof Error ? error.message : "UnknownError" }));
  }
}

export const sendWelcomeEmail = (userId: string) => sendEmailOnce({ userId, type: "welcome" });

/** The receipt for a verified Flutterwave charge. `amount` is already in naira (or the charge currency), not minor units. */
export async function sendPaymentThanksEmail(tx: { id: number; tx_ref: string; amount: number; currency: string; created_at?: string }): Promise<void> {
  try {
    const payment = await db.payment.findFirst({
      where: { reference: { in: [tx.tx_ref, `flw_${tx.id}`] } },
      select: { userId: true, order: { select: { items: true } }, subscriptionId: true },
    });
    if (!payment?.userId) return;
    let packageId = (payment.order?.items as { packageId?: string }[] | null)?.[0]?.packageId;
    if (!packageId && payment.subscriptionId) {
      packageId = (await db.subscription.findUnique({ where: { id: payment.subscriptionId }, select: { packageId: true } }))?.packageId;
    }
    const amount = new Intl.NumberFormat(tx.currency === "NGN" ? "en-NG" : "en-GB", { style: "currency", currency: tx.currency, maximumFractionDigits: tx.currency === "NGN" && Number.isInteger(tx.amount) ? 0 : 2 }).format(tx.amount);
    const paidAt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(
      tx.created_at ? new Date(tx.created_at) : new Date(),
    );
    await sendEmailOnce({
      userId: payment.userId,
      type: "payment-thanks",
      dedupeKey: tx.tx_ref,
      vars: { planName: (packageId && BILLING_COPY.pricing.names[packageId]) || "Libresci", amount, paidAt, reference: tx.tx_ref },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "email.failed", type: "payment-thanks", error: error instanceof Error ? error.message : "UnknownError" }));
  }
}
