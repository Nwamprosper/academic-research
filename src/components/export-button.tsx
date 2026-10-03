"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { exportPdfAction } from "@/lib/actions/locked-features";
import type { LockState } from "@/lib/billing/locks";
import type { ReasonCode } from "@/lib/billing/types";
import type { CitationStyleId } from "@/lib/ai/citations";
import { EXPORT_COPY } from "@/lib/copy/export";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { CheckIcon, DownloadIcon, LockIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass, cx } from "./ui";
import { useDismiss } from "./use-dismiss";
import { useUpgradePrompt } from "./upgrade-prompt";

const STYLES: CitationStyleId[] = ["apa", "harvard"];

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function filenameFrom(disposition: string | null): string {
  return /filename="([^"]+)"/.exec(disposition ?? "")?.[1] ?? "export.pdf";
}

/**
 * "Export as PDF" on the output page. `open` (Student / Pro): a menu to choose APA or Harvard (the project's style preselected), then the PDF
 * downloads (stored exports are fetched from /api/exports/[id]; without storage the PDF comes back directly).
 * `locked`: Free or a lapsed plan; the server action returns the reason and the upgrade screen opens.
 */
export function ExportButton({
  outputId,
  projectId,
  state,
  projectStyle = "apa",
  lockedMessage,
}: {
  outputId: string;
  projectId: string;
  state: LockState;
  /** The project's reference style, shown on the page (preselected and labelled). */
  projectStyle?: CitationStyleId;
  /** Shown under a locked button (e.g. a lapsed plan). */
  lockedMessage?: string;
}) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const { open, setOpen, ref } = useDismiss();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const locked = state !== "open";
  const defaultStyle = projectStyle;

  function blocked(reason: ReasonCode | undefined, message: string) {
    if (reason) openUpgrade({ reason });
    setNotice(reason === "EXPORT_LOCKED" ? null : message);
  }

  function clickLocked() {
    startTransition(async () => {
      const result = await exportPdfAction(outputId);
      if (!result.ok && "reason" in result) blocked(result.reason, result.message);
      else if (!result.ok) setNotice(result.message);
      else router.refresh();
    });
  }

  function exportAs(style: CitationStyleId) {
    setOpen(false);
    setNotice(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/outputs/${encodeURIComponent(outputId)}/export`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ style }),
        });
        const type = response.headers.get("content-type") ?? "";
        if (response.ok && type.startsWith("application/pdf")) {
          saveFile(await response.blob(), filenameFrom(response.headers.get("content-disposition")));
          setNotice(EXPORT_COPY.downloading);
          return;
        }
        const data = (await response.json().catch(() => ({}))) as { exportId?: string; error?: string; reason?: ReasonCode };
        if (response.ok && data.exportId) {
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a file download from an API route, not a page
          window.location.assign(`/api/exports/${encodeURIComponent(data.exportId)}`);
          setNotice(EXPORT_COPY.downloading);
          router.refresh();
          return;
        }
        blocked(data.reason, data.error ?? EXPORT_COPY.errors.failed);
      } catch {
        setNotice(EXPORT_COPY.errors.unavailable);
      }
    });
  }

  if (locked) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={clickLocked}
          disabled={pending}
          aria-describedby={`${outputId}-export-lock`}
          className={cx(buttonClass("secondary", "sm"), "text-muted")}
        >
          {pending ? <Loader silent className="text-xs" /> : <LockIcon className="size-3.5" />}
          {EXPORT_COPY.button}
        </button>
        <span id={`${outputId}-export-lock`} className="sr-only">
          {lockedMessage ?? UPGRADE_COPY.availableOnPaid}
        </span>
        {lockedMessage && <p className="mt-1.5 max-w-56 text-right text-xs leading-relaxed text-muted">{lockedMessage}</p>}
        {notice && notice !== lockedMessage && <Notice text={notice} />}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={pending}
        aria-expanded={open}
        aria-haspopup="menu"
        className={buttonClass("secondary", "sm")}
      >
        {pending ? <Loader silent className="text-xs" /> : <DownloadIcon className="size-3.5" />}
        {pending ? EXPORT_COPY.preparing : EXPORT_COPY.button}
      </button>
      {pending && (
        <span role="status" className="sr-only">
          {EXPORT_COPY.preparing}
        </span>
      )}
      {open && (
        <div role="menu" aria-label={EXPORT_COPY.menuLabel} className="animate-fade-up absolute right-0 top-full z-40 mt-2 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-faint">{EXPORT_COPY.menuLabel}</p>
          {STYLES.map((style) => (
            <button
              key={style}
              type="button"
              role="menuitem"
              onClick={() => exportAs(style)}
              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-sunken"
            >
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-accent">
                {style === defaultStyle && <CheckIcon className="size-3.5" strokeWidth={2.4} />}
              </span>
              <span className="min-w-0">
                <span className="block text-ink">{EXPORT_COPY.styles[style]}</span>
                {style === projectStyle && <span className="block text-xs text-faint">{EXPORT_COPY.currentStyle}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
      {notice && <Notice text={notice} />}
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="animate-fade-up absolute right-0 top-full z-20 mt-2 w-60 rounded-xl border border-line bg-surface px-3 py-2 text-xs leading-relaxed text-muted shadow-pop">
      {text}
    </p>
  );
}
