import Link from "next/link";
import type { ReactNode } from "react";
import { AUTH_COPY } from "@/lib/copy";
import { cx } from "./ui";

export function AuthTabs({ active }: { active: "login" | "register" }) {
  const tab = (isActive: boolean) =>
    cx(
      "flex-1 rounded-md px-4 py-1.5 text-center text-xs font-semibold transition-colors",
      isActive ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
    );
  return (
    <nav aria-label="Account" className="inline-flex w-48 rounded-lg bg-sunken p-1">
      <Link href="/login" className={tab(active === "login")} aria-current={active === "login" ? "page" : undefined}>
        {AUTH_COPY.signIn}
      </Link>
      <Link href="/register" className={tab(active === "register")} aria-current={active === "register" ? "page" : undefined}>
        {AUTH_COPY.signUp}
      </Link>
    </nav>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <div>
      <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight text-ink">{title}</h1>
      {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
    </div>
  );
}

export function AuthFooter({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-center text-sm text-muted">{children}</p>;
}