"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { UPLOADS_COPY as C } from "@/lib/copy/uploads";
import { acceptAttribute, formatBytes } from "@/lib/uploads/kinds";
import { LockIcon, PlusIcon, UploadIcon, XIcon } from "./icons";
import type { FilesConfig } from "./project-files";
import { buttonClass, cx } from "./ui";

type AcceptedConfig = Pick<FilesConfig, "kinds" | "maxFileBytes" | "maxImageBytes">;

/** The plan's accepted file types and size limits, as two lines of text. */
export function acceptedSummary(config: AcceptedConfig) {
  return {
    types: C.accepted(config.kinds.map((k) => C.kindNames[k]).join(", ")),
    sizes: C.sizeLimits(formatBytes(config.maxFileBytes), config.kinds.includes("image") ? formatBytes(config.maxImageBytes) : null),
  };
}

/** "+" inside the next-step input. Free plans see a small lock and get the upgrade screen instead of the dialog. */
export function AddMaterialsButton({ enabled, disabled, onClick }: { enabled: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={C.addMaterials}
      aria-haspopup="dialog"
      title={C.addMaterials}
      disabled={disabled}
      data-locked={enabled ? undefined : "true"}
      className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-60"
    >
      {enabled ? (
        <PlusIcon className="size-4.5" strokeWidth={2.2} />
      ) : (
        <span className="relative grid place-items-center">
          <PlusIcon className="size-4.5" strokeWidth={2.2} />
          <LockIcon className="absolute -bottom-1.5 -right-2 size-3 rounded-sm bg-sunken text-faint" />
        </span>
      )}
    </button>
  );
}

/** Title, explanation, accepted types and the two buttons of the add-materials dialog. */
export function AddMaterialsContent({
  titleId,
  config,
  configured,
  onClose,
  onChoose,
  onDropFiles,
  chooseRef,
  cancelRef,
}: {
  titleId: string;
  config: AcceptedConfig;
  configured: boolean;
  onClose: () => void;
  onChoose: () => void;
  /** Turns the accepted-types box into a drop zone. */
  onDropFiles?: (files: File[]) => void;
  chooseRef?: Ref<HTMLButtonElement>;
  cancelRef?: Ref<HTMLButtonElement>;
}) {
  const accepted = acceptedSummary(config);
  const [dragging, setDragging] = useState(false);
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <UploadIcon className="size-4.5" />
          </span>
          <h2 id={titleId} className="text-base font-bold tracking-tight text-ink">
            {C.addDialogTitle}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
          aria-label={C.cancel}
        >
          <XIcon className="size-4" />
        </button>
      </div>
      <p id={`${titleId}-body`} className="mt-3 text-sm leading-relaxed text-muted">
        {C.addDialogBody}
      </p>
      {configured ? (
        <div
          role={onDropFiles ? "button" : undefined}
          tabIndex={onDropFiles ? 0 : undefined}
          onClick={onDropFiles ? onChoose : undefined}
          onKeyDown={(e) => {
            if (onDropFiles && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              onChoose();
            }
          }}
          onDragOver={(e) => {
            if (!onDropFiles) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            if (!onDropFiles) return;
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) onDropFiles(Array.from(e.dataTransfer.files));
          }}
          className={cx(
            "mt-4 rounded-2xl border-2 border-dashed px-4 py-5 text-center text-xs leading-relaxed text-muted transition-colors",
            onDropFiles && "cursor-pointer hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
            dragging ? "border-accent bg-accent-soft/60" : "border-line-strong bg-sunken/60",
          )}
        >
          {onDropFiles && (
            <p className="mb-2 flex items-center justify-center gap-1.5 text-sm font-semibold text-ink">
              <UploadIcon className="size-4 text-accent" aria-hidden />
              {C.addDialogDrop}
            </p>
          )}
          <p className="font-semibold text-ink">{C.addDialogTypes}</p>
          <p className="mt-0.5">{accepted.types}</p>
          <p>{accepted.sizes}</p>
        </div>
      ) : (
        <p role="status" className="mt-4 rounded-xl bg-sunken px-3.5 py-2.5 text-sm text-muted">
          {C.notSetUp}
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button ref={cancelRef} type="button" onClick={onClose} className={buttonClass("ghost", "sm")}>
          {C.cancel}
        </button>
        {configured && (
          <button ref={chooseRef} type="button" onClick={onChoose} className={buttonClass("primary", "sm")}>
            {C.addDialogChoose}
          </button>
        )}
      </div>
    </>
  );
}

/**
 * Opened by the "+" in the next-step bar (Student and Pro): explains what to upload, lists the plan's
 * accepted types, then hands the chosen files to the shared upload flow. Bottom sheet on narrow screens.
 */
export function AddMaterialsDialog({
  open,
  config,
  configured,
  onClose,
  onFiles,
}: {
  open: boolean;
  config: FilesConfig;
  /** False when storage is not set up (production without a Blob token). */
  configured: boolean;
  onClose: () => void;
  onFiles: (files: File[]) => void;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    (chooseRef.current ?? cancelRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-overlay" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-body`}
        className="animate-fade-up relative w-full rounded-t-3xl border border-line bg-surface p-5 pb-8 shadow-pop sm:max-w-md sm:rounded-3xl sm:p-6"
      >
        <AddMaterialsContent
          titleId={titleId}
          config={config}
          configured={configured}
          onClose={onClose}
          onChoose={() => inputRef.current?.click()}
          onDropFiles={onFiles}
          chooseRef={chooseRef}
          cancelRef={cancelRef}
        />
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={acceptAttribute(config.kinds)}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const files = e.target.files;
            if (files?.length) onFiles(Array.from(files));
            e.target.value = "";
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
