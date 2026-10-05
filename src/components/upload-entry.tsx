"use client";

import { useState } from "react";
import { startUploadAction } from "@/lib/actions/locked-features";
import type { LockState } from "@/lib/billing/locks";
import { ERROR_COPY } from "@/lib/copy/loading";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { LockIcon, UploadIcon } from "./icons";
import { Loader } from "./loader";
import { cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";
import { useUpgradePrompt } from "./upgrade-prompt";

/**
 * "Upload files" entry on the project page. `locked`: Free (the server action rejects with NEED_UPGRADE
 * and the upgrade screen opens); `coming-soon`: plan includes uploads, feature arrives in 3C; `open`:
 * calls `onOpen` (3C passes the real upload flow here).
 */
export function UploadEntry({
  projectId,
  state,
  onOpen,
}: {
  projectId: string;
  state: LockState;
  onOpen?: () => void;
}) {
  const { openUpgrade } = useUpgradePrompt();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const locked = state === "locked";

  function click() {
    if (state === "open" && onOpen) {
      onOpen();
      return;
    }
    startTransition(async () => {
      const result = await startUploadAction(projectId);
      if ("reason" in result) {
        setNotice(null);
        openUpgrade({ reason: result.reason });
      } else {
        setNotice(result.message);
      }
    }, () => setNotice(ERROR_COPY.action));
  }

  return (
    <div>
      <button
        type="button"
        onClick={click}
        disabled={pending}
        className={cx(
          "flex w-full items-center gap-3 rounded-2xl border border-dashed px-4 py-3 text-left transition-colors disabled:cursor-wait",
          locked ? "border-line bg-surface hover:border-line-strong" : "border-line-strong bg-surface hover:bg-sunken",
        )}
      >
        <span className={cx("grid size-8 shrink-0 place-items-center rounded-full", locked ? "bg-sunken text-faint" : "bg-accent-soft text-accent")}>
          {pending ? <Loader silent className="text-xs" /> : locked ? <LockIcon className="size-4" /> : <UploadIcon className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cx("block text-sm font-semibold", locked ? "text-muted" : "text-ink")}>{UPGRADE_COPY.uploadFiles}</span>
          <span className="block text-xs text-faint">
            {locked ? UPGRADE_COPY.availableOnPaid : state === "coming-soon" ? UPGRADE_COPY.comingSoon : UPGRADE_COPY.uploadHint}
          </span>
        </span>
      </button>
      {notice && (
        <p role="status" className="animate-fade-up mt-2 text-xs leading-relaxed text-muted">
          {notice}
        </p>
      )}
    </div>
  );
}
