"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "./ui";

/** A read-only value with a Copy button (referral code and link). */
export function CopyField({ id, label, value, copyLabel, copiedLabel, mono, shareLabel }: { id: string; label: string; value: string; copyLabel: string; copiedLabel: string; mono?: boolean; shareLabel?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function share() {
    try {
      await navigator.share({ url: value });
    } catch {
      // The share sheet was dismissed.
    }
  }

  const shareSupported = useSyncExternalStore(
    () => () => {},
    () => typeof navigator.share === "function",
    () => false,
  );
  const canShare = Boolean(shareLabel) && shareSupported;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-ink">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-11 min-w-0 flex-1 rounded-lg border border-line bg-sunken px-3 text-sm text-ink ${mono ? "font-mono tracking-wider" : ""}`}
        />
        <Button type="button" variant="secondary" size="lg" onClick={copy}>
          <span aria-live="polite">{copied ? copiedLabel : copyLabel}</span>
        </Button>
        {canShare && (
          <Button type="button" size="lg" onClick={share}>
            {shareLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
