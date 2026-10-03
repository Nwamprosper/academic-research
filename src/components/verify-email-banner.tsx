"use client";

import { useState, useTransition } from "react";
import { resendVerificationAction, type ResendResult } from "@/lib/actions/verify-email";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";
import { MailIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass } from "./ui";

/** Shown in the app shell until an email/password account confirms its address. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [result, setResult] = useState<ResendResult | null>(null);
  const [pending, startTransition] = useTransition();

  function resend() {
    startTransition(async () => {
      setResult(await resendVerificationAction());
    });
  }

  return (
    <div role="status" className="mx-4 mb-2 rounded-2xl border border-paywall/30 bg-paywall-bg px-4 py-3 sm:mx-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <MailIcon className="size-4.5 shrink-0 text-paywall" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold text-ink">{VERIFY_EMAIL_COPY.banner}</p>
          <p className="text-xs text-muted">{VERIFY_EMAIL_COPY.bannerDetail(email)}</p>
        </div>
        <button type="button" onClick={resend} disabled={pending} className={buttonClass("secondary", "sm")}>
          {pending ? <Loader label={VERIFY_EMAIL_COPY.resending} showLabel /> : VERIFY_EMAIL_COPY.resend}
        </button>
      </div>
      {result && (
        <p aria-live="polite" className={result.ok ? "mt-2 text-xs text-oa" : "mt-2 text-xs text-danger"}>
          {result.message}
        </p>
      )}
      {result?.devUrl && (
        <p className="mt-1 text-xs text-paywall">
          <span className="font-semibold">{VERIFY_EMAIL_COPY.devLink}</span>{" "}
          <a href={result.devUrl} className="break-all underline">
            {result.devUrl}
          </a>
        </p>
      )}
    </div>
  );
}
