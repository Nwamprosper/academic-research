import Link from "next/link";
import type { ReactNode } from "react";
import { SearchIcon } from "./icons";
import { Badge, cx } from "./ui";

export function AuthTabs({ active }: { active: "login" | "register" }) {
  const tab = (isActive: boolean) =>
    cx(
      "flex-1 rounded-md px-4 py-1.5 text-center text-xs font-semibold transition-colors",
      isActive ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
    );
  return (
    <nav aria-label="Account" className="inline-flex w-48 rounded-lg bg-sunken p-1">
      <Link href="/login" className={tab(active === "login")} aria-current={active === "login" ? "page" : undefined}>
        Sign in
      </Link>
      <Link href="/register" className={tab(active === "register")} aria-current={active === "register" ? "page" : undefined}>
        Sign up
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

function Bars({ widths }: { widths: string[] }) {
  return (
    <div className="space-y-2">
      {widths.map((w, i) => (
        <div key={i} className={cx("h-2 rounded-full bg-sunken", w)} />
      ))}
    </div>
  );
}

/** Decorative preview of the product, echoing the home search and a project card. */
export function AuthIllustration() {
  return (
    <div aria-hidden="true" className="relative hidden flex-1 items-center justify-center overflow-hidden border-l border-line bg-sunken/60 lg:flex">
      <div className="absolute -right-32 -top-32 size-96 rounded-full bg-accent/10 blur-3xl" />
      <div className="relative w-full max-w-md space-y-7 px-10">
        <div className="flex h-12 items-center gap-3 rounded-full border border-line bg-surface px-5 text-sm font-medium text-ink shadow-soft">
          <SearchIcon className="size-4 text-faint" />
          Sleep and memory consolidation
        </div>
        <div className="ml-12 rounded-2xl border border-line bg-surface p-5 shadow-soft">
          <p className="text-sm font-semibold text-ink">Sleep and memory consolidation</p>
          <p className="mt-0.5 text-xs text-muted">24 sources collected</p>
          <div className="mt-4">
            <Bars widths={["w-full", "w-4/5", "w-3/5"]} />
          </div>
        </div>
        <div className="w-60 rounded-2xl border border-line bg-surface p-4 shadow-soft">
          <Badge tone="accent">Draft outline</Badge>
          <div className="mt-3">
            <Bars widths={["w-full", "w-2/3"]} />
          </div>
        </div>
      </div>
    </div>
  );
}
