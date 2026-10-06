"use client";

import { useState } from "react";
import { Button } from "./ui";

/** A read-only value with a Copy button (referral code and link). */
export function CopyField({ id, label, value, copyLabel, copiedLabel, mono }: { id: string; label: string; value: string; copyLabel: string; copiedLabel: string; mono?: boolean }) {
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
          className={`h-10 min-w-0 flex-1 rounded-lg border border-line bg-sunken px-3 text-sm text-ink ${mono ? "font-mono tracking-wider" : ""}`}
        />
        <Button type="button" variant="secondary" onClick={copy}>
          <span aria-live="polite">{copied ? copiedLabel : copyLabel}</span>
        </Button>
      </div>
    </div>
  );
}
