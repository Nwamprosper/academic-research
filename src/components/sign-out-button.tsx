"use client";

import { useRef, useState, type ReactNode } from "react";
import { logoutAction } from "@/lib/actions/auth";
import { ACCOUNT_MENU_COPY } from "@/lib/copy/plans";
import { Loader } from "./loader";

/**
 * Signs out on the first tap: shows "Signing out…" at once, ignores repeat taps, then loads the sign-in page
 * with a full navigation so no signed-in page or client cache survives.
 */
export function SignOutButton({ className, icon, role }: { className: string; icon?: ReactNode; role?: "menuitem" }) {
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  async function signOut() {
    if (started.current) return;
    started.current = true;
    setBusy(true);
    try {
      await logoutAction();
    } catch (error) {
      console.error(error);
    }
    window.location.replace("/login");
  }

  return (
    <button type="button" role={role} onClick={signOut} disabled={busy} aria-busy={busy} className={className}>
      {busy ? <Loader silent className="size-4" /> : icon}
      <span aria-live="polite">{busy ? ACCOUNT_MENU_COPY.signingOut : ACCOUNT_MENU_COPY.signOut}</span>
    </button>
  );
}
