"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader } from "./loader";

/** Inside a form: shows the inline loader instead of `children` while the form is submitting. */
export function FormPending({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  const { pending } = useFormStatus();
  return pending ? <Loader label={label} className={className} /> : children;
}
