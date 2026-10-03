import "server-only";
import { Resend } from "resend";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    subject: "Reset your Academic Research password",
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
