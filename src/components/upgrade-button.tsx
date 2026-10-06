"use client";

import Link from "next/link";
import { useState } from "react";
import { checkoutHref } from "@/lib/billing/links";
import { BILLING_COPY } from "@/lib/copy/billing";
import { buttonClass } from "./ui";

/** Opens checkout for one package or plan; without a payment provider it explains that payments are paused. */
export function UpgradeButton({ plan, label = BILLING_COPY.pricing.buy, checkout = false, variant = "primary" }: { plan: string; label?: string; checkout?: boolean; variant?: "primary" | "secondary" }) {
  const [notice, setNotice] = useState(false);
  if (!checkout) {
    return (
      <div>
        <button type="button" onClick={() => setNotice(true)} className={buttonClass(variant, "md", "w-full")}>
          {label}
        </button>
        {notice && (
          <p role="status" className="animate-fade-up mt-2 text-xs leading-relaxed text-muted">
            {BILLING_COPY.pricing.unavailable}
          </p>
        )}
      </div>
    );
  }
  return (
    <Link href={checkoutHref([plan])} className={buttonClass(variant, "md", "w-full")}>
      {label}
    </Link>
  );
}
