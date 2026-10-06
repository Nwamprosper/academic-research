"use client";

import { useState } from "react";
import { revokeDeviceAction, signOutEverywhereAction } from "@/lib/actions/security";
import { BILLING_COPY } from "@/lib/copy/billing";
import { ERROR_COPY } from "@/lib/copy/loading";
import { ShieldIcon } from "./icons";
import { Loader } from "./loader";
import { Badge, buttonClass, Card } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const S = BILLING_COPY.security;

export type DeviceRow = { id: string; label: string; lastSeen: string; current: boolean };

/** Signed-in devices with a sign-out per device, and "sign out of all devices" behind a confirmation. */
export function DeviceList({ devices, maxDevices }: { devices: DeviceRow[]; maxDevices: number }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function revoke(id: string) {
    setError(null);
    startTransition(() => revokeDeviceAction(id), () => setError(ERROR_COPY.action));
  }

  function signOutAll() {
    setError(null);
    startTransition(() => signOutEverywhereAction(), () => setError(ERROR_COPY.action));
  }

  return (
    <section aria-labelledby="devices" className="mt-8">
      <h2 id="devices" className="flex items-center gap-2 text-base font-bold text-ink">
        <ShieldIcon className="size-4.5 text-accent" />
        {S.title}
      </h2>
      <p className="mt-1 text-sm text-muted">{S.body(maxDevices)}</p>
      <Card className="mt-3 p-0">
        <ul className="divide-y divide-line">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                  {d.label}
                  {d.current && <Badge tone="accent">{S.thisDevice}</Badge>}
                </span>
                <span className="block text-xs text-faint">{S.lastSeen(d.lastSeen)}</span>
              </span>
              {!d.current && (
                <button type="button" onClick={() => revoke(d.id)} disabled={pending} className={buttonClass("ghost", "sm", "shrink-0")}>
                  {S.signOutDevice}
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="border-t border-line px-5 py-4">
          {confirming ? (
            <div className="space-y-3">
              <p className="text-sm text-ink">{S.signOutAllConfirm}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={signOutAll} disabled={pending} aria-busy={pending} className={buttonClass("danger", "sm")}>
                  {pending && <Loader silent className="text-xs" />}
                  {S.signOutAllYes}
                </button>
                <button type="button" onClick={() => setConfirming(false)} disabled={pending} className={buttonClass("ghost", "sm")}>
                  {S.keepSignedIn}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={buttonClass("secondary", "sm")}>
              {S.signOutAll}
            </button>
          )}
          {error && (
            <p role="status" className="mt-2 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      </Card>
    </section>
  );
}
