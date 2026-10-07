"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LOADING_COPY } from "@/lib/copy/loading";
import { Loader } from "./loader";
import { Button, type ButtonSize, type ButtonVariant } from "./ui";

export function SubmitButton({
  children,
  pendingText,
  variant = "primary",
  size = "md",
  className,
  disabled = false,
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending || disabled} aria-busy={pending} className={className}>
      {pending ? <Loader label={pendingText ?? LOADING_COPY.working} showLabel /> : children}
    </Button>
  );
}
