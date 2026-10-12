"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { exportPdfAction } from "@/lib/actions/locked-features";
import type { LockState } from "@/lib/billing/locks";
import type { ReasonCode } from "@/lib/billing/types";
import type { CitationStyleId } from "@/lib/ai/citations";
import { EXPORT_COPY } from "@/lib/copy/export";
import { EXPORT_MIME, type DocumentFormat } from "@/lib/export/formats";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { CheckIcon, ChevronDownIcon, DownloadIcon, LockIcon } from "./icons";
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

function filenameFrom(disposition: string | null, format: DocumentFormat): string {
  return /filename="([^"]+)"/.exec(disposition ?? "")?.[1] ?? `export.${format}`;
}

type ExportOptions = {
  outputId: string;
  projectId: string;
  format: DocumentFormat;
  lockedMessage?: string;
  upgradeMessage?: string;
};

/**
 * Downloads one output in one format. `exportAs` fetches the file (stored exports come from
 * /api/exports/[id]; without storage the file comes back directly). `clickLocked`: Word opens the upgrade
 * screen straight away, PDF asks the server for the reason first.
 */
function useDocumentExport({ outputId, projectId, format, lockedMessage, upgradeMessage }: ExportOptions) {
  const copy = EXPORT_COPY.formats[format];
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function blocked(reason: ReasonCode | undefined, message: string) {
    if (reason) openUpgrade({ reason, message: upgradeMessage });
    setNotice(reason === "EXPORT_LOCKED" || (reason === "NEED_UPGRADE" && upgradeMessage) ? null : message);
  }

  function clickLocked() {
    if (format !== "pdf" && !lockedMessage) {
      openUpgrade({ reason: "NEED_UPGRADE", message: upgradeMessage });
      return;
    }
    startTransition(async () => {
      try {
        const result = await exportPdfAction(outputId);
        if (!result.ok && "reason" in result) blocked(result.reason, result.message);
        else if (!result.ok) setNotice(result.message);
        else router.refresh();
      } catch {
        setNotice(EXPORT_COPY.errors.unavailable);
      }
    });
  }

  function exportAs(style: CitationStyleId) {
    setNotice(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/outputs/${encodeURIComponent(outputId)}/export`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ style, format }),
        });
        const type = response.headers.get("content-type") ?? "";
        if (response.ok && type.startsWith(EXPORT_MIME[format])) {
          saveFile(await response.blob(), filenameFrom(response.headers.get("content-disposition"), format));
          setNotice(copy.downloading);
          return;
        }
        const data = (await response.json().catch(() => ({}))) as { exportId?: string; error?: string; reason?: ReasonCode };
        if (response.ok && data.exportId) {
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a file download from an API route, not a page
          window.location.assign(`/api/exports/${encodeURIComponent(data.exportId)}`);
          setNotice(copy.downloading);
          router.refresh();
          return;
        }
        blocked(data.reason, data.error ?? EXPORT_COPY.errors.failed);
      } catch {
        setNotice(EXPORT_COPY.errors.unavailable);
      }
    });
  }

  return { copy, notice, setNotice, pending, exportAs, clickLocked };
}

/**
 * "Export as PDF" / "Export as Word". `open`: a menu to choose APA or Harvard (the project's style
 * preselected), then the file downloads. `locked`: the plan lacks the format or has lapsed.
 */
export function ExportButton({
  outputId,
  projectId,
  state,
  format = "pdf",
  projectStyle = "apa",
  lockedMessage,
  upgradeMessage,
}: {
  outputId: string;
  projectId: string;
  state: LockState;
  format?: DocumentFormat;
  /** The project's reference style, shown on the page (preselected and labelled). */
  projectStyle?: CitationStyleId;
  /** Shown under a locked button (e.g. a lapsed plan). */
  lockedMessage?: string;
  /** Shown on the upgrade screen when a locked button is pressed. */
  upgradeMessage?: string;
}) {
  const { copy, notice, pending, exportAs, clickLocked } = useDocumentExport({ outputId, projectId, format, lockedMessage, upgradeMessage });
  const { open, setOpen, ref } = useDismiss();
  const locked = state !== "open";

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
          {copy.button}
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
        {pending ? copy.preparing : copy.button}
      </button>
      {pending && (
        <span role="status" className="sr-only">
          {copy.preparing}
        </span>
      )}
      {open && (
        <div role="menu" aria-label={EXPORT_COPY.menuLabel} className="animate-fade-up absolute right-0 top-full z-40 mt-2 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-faint">{EXPORT_COPY.menuLabel}</p>
          {STYLES.map((style) => (
            <StyleItem
              key={style}
              style={style}
              projectStyle={projectStyle}
              onClick={() => {
                setOpen(false);
                exportAs(style);
              }}
            />
          ))}
        </div>
      )}
      {notice && <Notice text={notice} />}
    </div>
  );
}

/** The output page's one "Download" button: PDF and Word, each in APA or Harvard; locked formats explain why. */
export function DownloadMenu({
  outputId,
  projectId,
  pdf,
  docx,
  projectStyle = "apa",
  lockedMessage,
  docxUpgradeMessage,
  className,
  buttonClassName,
}: {
  outputId: string;
  projectId: string;
  pdf: LockState;
  docx: LockState;
  projectStyle?: CitationStyleId;
  lockedMessage?: string;
  docxUpgradeMessage?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const pdfExport = useDocumentExport({ outputId, projectId, format: "pdf", lockedMessage });
  const docxExport = useDocumentExport({ outputId, projectId, format: "docx", lockedMessage, upgradeMessage: docxUpgradeMessage });
  const { open, setOpen, ref } = useDismiss();
  const pending = pdfExport.pending || docxExport.pending;
  const preparing = pdfExport.pending ? pdfExport.copy.preparing : docxExport.copy.preparing;
  const notice = pdfExport.notice ?? docxExport.notice;
  const formats = [
    { state: pdf, run: pdfExport },
    { state: docx, run: docxExport },
  ];

  return (
    <div ref={ref} className={cx("relative", className)}>
      <button
        type="button"
        onClick={() => {
          pdfExport.setNotice(null);
          docxExport.setNotice(null);
          setOpen(!open);
        }}
        disabled={pending}
        aria-busy={pending}
        aria-expanded={open}
        aria-haspopup="menu"
        className={buttonClassName ?? buttonClass("primary", "md")}
      >
        {pending ? <Loader silent className="text-sm" /> : <DownloadIcon className="size-4" />}
        {pending ? preparing : EXPORT_COPY.downloadMenu}
        {!pending && <ChevronDownIcon className={cx("size-4 transition-transform", open && "rotate-180")} aria-hidden />}
      </button>
      <span role="status" className="sr-only">
        {pending ? preparing : ""}
      </span>
      {open && <div className="fixed inset-0 z-[59] bg-overlay sm:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      {open && (
        <div
          role="menu"
          aria-label={EXPORT_COPY.downloadMenuLabel}
          className="animate-fade-up absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-pop max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:z-[60] max-sm:mt-0 max-sm:w-auto max-sm:rounded-b-none max-sm:p-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          {formats.map(({ state, run }, i) => (
            <div key={run.copy.label} className={cx(i > 0 && "mt-1 border-t border-line pt-1")}>
              <p className="flex items-center justify-between px-2.5 pb-1 pt-1.5 text-xs font-semibold text-faint">
                {run.copy.label}
                {state !== "open" && (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <LockIcon className="size-3" aria-hidden />
                    {EXPORT_COPY.locked}
                  </span>
                )}
              </p>
              {state === "open" ? (
                STYLES.map((style) => (
                  <StyleItem
                    key={style}
                    style={style}
                    projectStyle={projectStyle}
                    onClick={() => {
                      setOpen(false);
                      run.exportAs(style);
                    }}
                  />
                ))
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    run.clickLocked();
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-muted transition-colors hover:bg-sunken hover:text-ink"
                >
                  <LockIcon className="size-3.5 shrink-0" aria-hidden />
                  {run.copy.button}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {notice && !open && <Notice text={notice} />}
    </div>
  );
}

function StyleItem({ style, projectStyle, onClick }: { style: CitationStyleId; projectStyle: CitationStyleId; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex min-h-11 w-full items-start gap-2 rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors hover:bg-sunken"
    >
      <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-accent">
        {style === projectStyle && <CheckIcon className="size-3.5" strokeWidth={2.4} />}
      </span>
      <span className="min-w-0">
        <span className="block text-ink">{EXPORT_COPY.styles[style]}</span>
        {style === projectStyle && <span className="block text-xs text-faint">{EXPORT_COPY.currentStyle}</span>}
      </span>
    </button>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="animate-fade-up absolute right-0 top-full z-20 mt-2 w-60 rounded-xl border border-line bg-surface px-3 py-2 text-xs leading-relaxed text-muted shadow-pop">
      {text}
    </p>
  );
}
