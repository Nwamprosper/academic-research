"use client";

import { useState, useSyncExternalStore } from "react";
import { resendVerificationAction, type ResendResult } from "@/lib/actions/verify-email";
import { ERROR_COPY } from "@/lib/copy/loading";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";
import { MailIcon, XIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const DISMISS_KEY = "verify-email-banner-hidden";
const noSubscribe = () => () => {};

function hiddenThisSession() {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Shown in the app shell until an email/password account confirms its address. Hidden for the rest of the
 * browser session once closed; `canSend` is false when the server has no email provider.
 */
export function VerifyEmailBanner({ email, canSend = true }: { email: string; canSend?: boolean }) {
  const [result, setResult] = useState<ResendResult | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const [closed, setClosed] = useState(false);
  const storedHidden = useSyncExternalStore(noSubscribe, hiddenThisSession, () => false);

  if (closed || storedHidden) return null;

  function resend() {
    startTransition(async () => {
      setResult(await resendVerificationAction());
    }, () => setResult({ ok: false, message: ERROR_COPY.action }));
  }

  function close() {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage unavailable: hide for this page view only.
    }
    setClosed(true);
  }

  return (
    <div role="status" className="relative z-10 mx-4 mb-2 rounded-2xl border border-paywall/30 bg-paywall-bg px-3 py-2.5 sm:mx-6 sm:px-4">
      <div className="flex items-center gap-3">
        <MailIcon className="size-4.5 shrink-0 text-paywall" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold leading-snug text-ink">{VERIFY_EMAIL_COPY.banner}</p>
          <p className="truncate text-xs text-muted">{canSend ? VERIFY_EMAIL_COPY.bannerDetail(email) : VERIFY_EMAIL_COPY.bannerUnavailable}</p>
        </div>
        {canSend && (
          <button type="button" onClick={resend} disabled={pending} className={buttonClass("secondary", "sm", "shrink-0")}>
            {pending ? <Loader label={VERIFY_EMAIL_COPY.resending} showLabel /> : VERIFY_EMAIL_COPY.resend}
          </button>
        )}
        <button
          type="button"
          onClick={close}
          aria-label={VERIFY_EMAIL_COPY.dismiss}
          title={VERIFY_EMAIL_COPY.dismiss}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <XIcon className="size-4" />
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
