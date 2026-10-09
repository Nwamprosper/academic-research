import "server-only";
import { Resend } from "resend";
import { BILLING_COPY } from "@/lib/copy/billing";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    subject: "Reset your Libresci password",
    text: `Use this link to reset your password. It expires in 1 hour.\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
  });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

export async function sendVerificationEmail(to: string, verifyUrl: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    subject: VERIFY_EMAIL_COPY.emailSubject,
    text: VERIFY_EMAIL_COPY.emailBody(verifyUrl),
  });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

export async function sendCoinExpiryEmail(to: string, coins: number, date: string, appUrl: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    subject: BILLING_COPY.emails.expirySubject,
    text: BILLING_COPY.emails.expiryBody(coins, date, appUrl),
  });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

/** Plain-text email for support replies, renewal reminders and owner alerts. */
export async function sendPlainEmail(to: string, subject: string, text: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({ from: process.env.EMAIL_FROM!, to, subject, text });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

/** Up to 100 plain-text emails in one request (Resend batch API). Throws if the batch is refused. */
export async function sendPlainEmailBatch(messages: { to: string; subject: string; text: string }[]) {
  if (!messages.length) return;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.batch.send(messages.map((m) => ({ from: process.env.EMAIL_FROM!, ...m })));
  if (error) throw new Error(`Resend failed: ${error.message}`);
}

export async function sendRetentionEmail(to: string, days: number, deletionDate: string, plansUrl: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    subject: BILLING_COPY.emails.retentionSubject(days),
    text: BILLING_COPY.emails.retentionBody(days, deletionDate, plansUrl),
  });
  if (error) throw new Error(`Resend failed: ${error.message}`);
}
