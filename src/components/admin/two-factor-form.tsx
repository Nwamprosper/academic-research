"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmTwoFactorAction, verifyTwoFactorAction, type TwoFactorState } from "@/lib/actions/admin-auth";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { SubmitButton } from "../submit-button";
import { buttonClass, FormMessage, Input, Label } from "../ui";

const T = ADMIN_COPY.twoFactor;
const initial: TwoFactorState = {};

export function TwoFactorForm({ mode }: { mode: "setup" | "verify" }) {
  const [state, action] = useActionState(mode === "setup" ? confirmTwoFactorAction : verifyTwoFactorAction, initial);

  if (state.recoveryCodes) {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">{T.recoveryTitle}</h2>
        <p className="text-sm text-muted">{T.recoveryBody}</p>
        <ul className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-sunken/40 p-4 font-mono text-sm">
          {state.recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <Link href="/admin" className={buttonClass("primary", "md", "w-full")}>
          {T.recoveryDone}
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <FormMessage error={state.error} />
      <div>
        <Label htmlFor="code">{T.code}</Label>
        <Input
          id="code"
          name="code"
          inputMode={mode === "setup" ? "numeric" : "text"}
          autoComplete="one-time-code"
          autoFocus
          required
          maxLength={12}
          className="mt-1 font-mono tracking-widest"
        />
      </div>
      <SubmitButton className="w-full">{mode === "setup" ? T.confirm : T.verify}</SubmitButton>
    </form>
  );
}
