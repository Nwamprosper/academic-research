"use client";

import { useActionState } from "react";
import { regenerateRecoveryAction } from "@/lib/actions/admin-settings";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { SubmitButton } from "../submit-button";

const S = ADMIN_COPY.settings;

export function RecoveryCodesForm() {
  const [state, action] = useActionState(regenerateRecoveryAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.codes ? (
        <>
          <p className="text-sm text-muted">{ADMIN_COPY.twoFactor.recoveryBody}</p>
          <ul className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-sunken/40 p-3 font-mono text-sm">
            {state.codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      ) : (
        <SubmitButton size="sm" variant="secondary">
          {S.regenerate}
        </SubmitButton>
      )}
    </form>
  );
}
