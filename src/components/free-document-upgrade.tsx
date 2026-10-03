"use client";

import { useEffect, useRef } from "react";
import { markFreeUpgradePromptShownAction } from "@/lib/actions/locked-features";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { useUpgradePrompt } from "./upgrade-prompt";

/** Opens the upgrade screen once, right after the Free plan's document is ready, and records it. */
export function FreeDocumentUpgrade({ documentKind }: { documentKind: string }) {
  const { openUpgrade } = useUpgradePrompt();
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    const name = UPGRADE_COPY.documentNames[documentKind] ?? UPGRADE_COPY.documentNames["lit-review"];
    openUpgrade({ message: UPGRADE_COPY.freeDocumentReady(name) });
    void markFreeUpgradePromptShownAction();
  }, [documentKind, openUpgrade]);
  return null;
}
