"use client";

import { useRef, type ReactNode } from "react";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { SubmitButton } from "../submit-button";
import { Button, Label, Textarea, type ButtonVariant } from "../ui";

const C = ADMIN_COPY.confirm;

/**
 * A form whose button first opens a confirmation dialog summarising the effect (for example the amount
 * of money or coins) and asking for a reason, which the server action saves in the audit log.
 */
export function ConfirmForm({
  action,
  label,
  summary,
  children,
  variant = "secondary",
  reason = true,
  className,
}: {
  action: (form: FormData) => void | Promise<void>;
  label: string;
  summary: ReactNode;
  children?: ReactNode;
  variant?: ButtonVariant;
  reason?: boolean;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  return (
    <form action={action} className={className}>
      {children}
      <Button type="button" size="sm" variant={variant} onClick={() => dialogRef.current?.showModal()}>
        {label}
      </Button>
      <dialog
        ref={dialogRef}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-5 text-ink backdrop:bg-black/40"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
      >
        <h2 className="text-base font-bold">{C.title}</h2>
        <div className="mt-2 text-sm text-muted">{summary}</div>
        {reason && (
          <div className="mt-4">
            <Label htmlFor={`reason-${label}`}>{C.reason}</Label>
            <Textarea id={`reason-${label}`} name="reason" required minLength={3} maxLength={300} rows={2} />
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => dialogRef.current?.close()}>
            {C.cancel}
          </Button>
          <SubmitButton size="sm" variant={variant === "danger" ? "inverse" : "primary"}>
            {C.go}
          </SubmitButton>
        </div>
      </dialog>
    </form>
  );
}
