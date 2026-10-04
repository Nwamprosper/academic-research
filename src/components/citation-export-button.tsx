"use client";

import type { LockState } from "@/lib/billing/locks";
import { EXPORT_COPY } from "@/lib/copy/export";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { CITATION_FORMATS } from "@/lib/export/formats";
import { DownloadIcon, LockIcon } from "./icons";
import { buttonClass, cx } from "./ui";
import { useDismiss } from "./use-dismiss";
import { useUpgradePrompt } from "./upgrade-prompt";

const C = EXPORT_COPY.citations;

/**
 * "Export citations" (Pro): BibTeX or RIS of an output's cited sources (`outputId`) or of the project's
 * picked papers. Other plans see the button locked; pressing it opens the upgrade screen.
 */
export function CitationExportButton({ projectId, outputId, state }: { projectId: string; outputId?: string; state: LockState }) {
  const { openUpgrade } = useUpgradePrompt();
  const { open, setOpen, ref } = useDismiss();

  if (state !== "open") {
    return (
      <button
        type="button"
        onClick={() => openUpgrade({ reason: "NEED_UPGRADE", message: UPGRADE_COPY.friction.citations })}
        className={cx(buttonClass("secondary", "sm"), "text-muted")}
      >
        <LockIcon className="size-3.5" />
        {C.button}
      </button>
    );
  }

  const href = (format: string) =>
    `/api/projects/${encodeURIComponent(projectId)}/citations?format=${format}${outputId ? `&outputId=${encodeURIComponent(outputId)}` : ""}`;

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className={buttonClass("secondary", "sm")}>
        <DownloadIcon className="size-3.5" />
        {C.button}
      </button>
      {open && (
        <div role="menu" aria-label={C.menuLabel} className="animate-fade-up absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-faint">{outputId ? C.outputHint : C.savedHint}</p>
          {CITATION_FORMATS.map((format) => (
            <a
              key={format}
              role="menuitem"
              href={href(format)}
              download
              onClick={() => setOpen(false)}
              className="block rounded-lg px-2.5 py-2 text-sm text-ink transition-colors hover:bg-sunken"
            >
              {C.formats[format]}
            </a>
          ))}
          <p className="px-2.5 pb-1.5 pt-1 text-xs leading-relaxed text-faint">{C.hint}</p>
        </div>
      )}
    </div>
  );
}
