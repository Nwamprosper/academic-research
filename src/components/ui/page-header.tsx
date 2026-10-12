import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "../icons";
import { cx } from "../ui";

/** Page title in Fraunces (H1), with an optional back link, hint and right-hand action. */
export function PageHeader({
  title,
  subtitle,
  back,
  hint,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: { href: string; label: string };
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx("mb-6", className)}>
      {back && (
        <Link href={back.href} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-muted hover:text-ink">
          <ArrowLeftIcon className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex items-start justify-between gap-3">
        <h1 className="flex min-w-0 items-center gap-2 font-display text-[length:var(--text-h1)] font-semibold leading-[var(--text-h1-leading)] tracking-tight text-ink">
          {title}
          {hint}
        </h1>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
    </header>
  );
}
