"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { sendPhoneCodeAction, verifyPhoneCodeAction } from "@/lib/actions/groups";
import { BILLING_COPY } from "@/lib/copy/billing";
import { Loader } from "./loader";
import { Button, Card, FormMessage, Input, Label } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const P = BILLING_COPY.phone;

/**
 * Phone number, then the 6-digit SMS code; refreshes the page once the number is verified. `again` is the
 * masked number of an account whose verification ended with "Sign out of all devices".
 */
export function PhoneVerify({ again }: { again?: string | null }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useSafeTransition();
  const failed = () => setError(P.errors.SEND_FAILED);

  function send(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await sendPhoneCodeAction(phone);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSent(true);
      setDevCode(result.devCode ?? null);
    }, failed);
  }

  function verify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await verifyPhoneCodeAction(code);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    }, failed);
  }

  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">{again ? P.againTitle : P.title}</h2>
      <p className="mt-1 text-sm text-muted">{again ? P.againBody(again) : P.body}</p>
      <form onSubmit={send} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Label htmlFor="phone-number">{P.label}</Label>
          <Input
            id="phone-number"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={P.placeholder}
            maxLength={20}
            required
          />
        </div>
        <Button type="submit" variant={sent ? "secondary" : "primary"} disabled={pending || !phone.trim()}>
          {pending && !sent ? <Loader label={P.send} /> : P.send}
        </Button>
      </form>
      {sent && (
        <form onSubmit={verify} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label htmlFor="phone-code">{P.codeLabel}</Label>
            <Input
              id="phone-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={8}
              required
            />
          </div>
          <Button type="submit" disabled={pending || code.replace(/\D/g, "").length < 6}>
            {pending ? <Loader label={P.verify} /> : P.verify}
          </Button>
        </form>
      )}
      {devCode && <p className="mt-2 text-xs text-faint">{P.devCode(devCode)}</p>}
      {error && (
        <div className="mt-3">
          <FormMessage error={error} />
        </div>
      )}
    </Card>
  );
}
