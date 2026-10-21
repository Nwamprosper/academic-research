import "server-only";
import { Resend } from "resend";
import { BILLING_COPY } from "@/lib/copy/billing";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";
import { textToHtml, validSender } from "@/lib/email-html";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

/** The sender; a malformed EMAIL_FROM (not name@host or Name <name@host>) fails with a clear message. */
function sender(): string {
  const from = process.env.EMAIL_FROM?.trim();
  if (!validSender(from)) throw new Error("EMAIL_FROM is not a valid sender address (use name@yourdomain.com or Name <name@yourdomain.com>)");
  return from!;
}

type Message = { to: string; subject: string; text: string };

async function send({ to, subject, text }: Message) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({ from: sender(), to, subject, text, html: textToHtml(text) });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

export const sendPasswordResetEmail = (to: string, resetUrl: string) =>
  send({ to, subject: "Reset your Libresci password", text: `Use this link to reset your password. It expires in 1 hour.

${resetUrl}

If you did not request this, you can ignore this email.` });

export const sendVerificationEmail = (to: string, verifyUrl: string) =>
  send({ to, subject: VERIFY_EMAIL_COPY.emailSubject, text: VERIFY_EMAIL_COPY.emailBody(verifyUrl) });

export const sendCoinExpiryEmail = (to: string, coins: number, date: string, appUrl: string) =>
  send({ to, subject: BILLING_COPY.emails.expirySubject, text: BILLING_COPY.emails.expiryBody(coins, date, appUrl) });

/** Email for support replies, renewal reminders and owner alerts. */
export const sendPlainEmail = (to: string, subject: string, text: string) => send({ to, subject, text });

/** Up to 100 emails in one request (Resend batch API). Throws if the batch is refused. */
export async function sendPlainEmailBatch(messages: Message[]) {
  if (!messages.length) return;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = sender();
  const { error } = await resend.batch.send(messages.map((m) => ({ from, ...m, html: textToHtml(m.text) })));
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

export const sendRetentionEmail = (to: string, days: number, deletionDate: string, plansUrl: string) =>
  send({ to, subject: BILLING_COPY.emails.retentionSubject(days), text: BILLING_COPY.emails.retentionBody(days, deletionDate, plansUrl) });
