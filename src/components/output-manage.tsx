"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { deleteOutputAction, renameOutputAction } from "@/lib/actions/outputs";
import { OUTPUT_MANAGE_COPY } from "@/lib/copy/outputs";
import { MoreIcon, PencilIcon, XIcon } from "./icons";
import { Button, Input } from "./ui";

const C = OUTPUT_MANAGE_COPY;
const MAX_TITLE = 120;

/** "Rename" and "Delete" for one output, beside its date on the output page. */
export function OutputManage({ projectId, outputId, title }: { projectId: string; outputId: string; title: string | null }) {
  const router = useRouter();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [value, setValue] = useState(title ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && e.target !== triggerRef.current) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function rename(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await renameOutputAction(projectId, outputId, value);
      if (!result.ok) return setError(result.message);
      setRenaming(false);
      router.refresh();
    });
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      const result = await deleteOutputAction(projectId, outputId);
      if (!result.ok) {
        setConfirming(false);
        setError(result.message);
        return;
      }
      router.push(`/projects/${projectId}`);
    });
  }

  return (
    <>
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={C.menu}
          title={C.menu}
          className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-ink"
        >
          <MoreIcon className="size-4" />
        </button>
        {open && (
          <div ref={menuRef} id={menuId} role="menu" className="animate-fade-up absolute right-0 z-30 mt-1 w-40 rounded-xl border border-line bg-surface p-1 shadow-pop">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setValue(title ?? "");
                setRenaming(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink hover:bg-sunken"
            >
              <PencilIcon className="size-4 text-muted" />
              {C.rename}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setConfirming(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-danger hover:bg-danger-bg"
            >
              <XIcon className="size-4" />
              {C.delete}
            </button>
          </div>
        )}
      </div>

      {renaming && (
        <form onSubmit={rename} className="animate-fade-up col-span-full mt-3 w-full">
          <label htmlFor={`${menuId}-title`} className="block text-xs font-semibold text-ink">
            {C.renameLabel}
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <Input id={`${menuId}-title`} value={value} onChange={(e) => setValue(e.target.value)} maxLength={MAX_TITLE} autoFocus className="min-w-0 flex-1" />
            <Button type="submit" size="sm" loading={pending}>
              {pending ? C.saving : C.save}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)} disabled={pending}>
              {C.cancel}
            </Button>
          </div>
          <p className="mt-1 text-xs text-faint">{C.renameHint}</p>
        </form>
      )}
      {error && (
        <p role="alert" className="col-span-full mt-2 w-full text-xs text-danger">
          {error}
        </p>
      )}
      {confirming && <DeleteDialog pending={pending} onCancel={() => setConfirming(false)} onConfirm={remove} />}
    </>
  );
}

function DeleteDialog({ pending, onCancel, onConfirm }: { pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>("button") ?? []);
      const index = buttons.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? index - 1 : index + 1;
      e.preventDefault();
      buttons[(next + buttons.length) % buttons.length]?.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-[75] grid place-items-center bg-overlay p-4" onPointerDown={(e) => e.target === e.currentTarget && !pending && onCancel()}>
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="output-delete-title"
        aria-describedby="output-delete-body"
        onKeyDown={onKeyDown}
        className="animate-fade-up w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-pop"
      >
        <h2 id="output-delete-title" className="text-base font-semibold text-ink">
          {C.deleteTitle}
        </h2>
        <p id="output-delete-body" className="mt-2 text-sm leading-relaxed text-muted">
          {C.deleteBody}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" data-autofocus onClick={onCancel} disabled={pending} className="h-9 rounded-lg px-3.5 text-sm font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink">
            {C.cancel}
          </button>
          <button type="button" onClick={onConfirm} disabled={pending} aria-busy={pending} className="h-9 rounded-lg bg-danger px-3.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60">
            {pending ? C.deleting : C.deleteConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
