"use client";

import { useState } from "react";
import { PLANS_COPY } from "@/lib/copy/plans";
import { buttonClass } from "./ui";

/** Paystack checkout arrives in Phase 3F; until then the button explains that payments are coming. */
export function UpgradeButton({ label = PLANS_COPY.upgrade, notice: noticeText = PLANS_COPY.comingSoon }: { label?: string; notice?: string }) {
  const [notice, setNotice] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setNotice(true)} className={buttonClass("primary", "md", "w-full")}>
        {label}
      </button>
      {notice && (
        <p role="status" className="animate-fade-up mt-2 text-xs leading-relaxed text-muted">
          {noticeText}
        </p>
      )}
    </div>
  );
}
