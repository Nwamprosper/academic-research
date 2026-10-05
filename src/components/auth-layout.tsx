import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/copy";
import { BookOpenIcon } from "./icons";

/** The one card every sign-in screen sits in: an icon tile, then the page's heading and form. */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8">
      <Link
        href="/"
        aria-label={`${APP_NAME} home`}
        className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent-ink transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:hover:scale-100"
      >
        <BookOpenIcon className="size-6" />
      </Link>
      <div className="mt-6">{children}</div>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <div>
      <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight text-ink">{title}</h1>
      {subtitle && <p className="mt-1.5 text-[0.9375rem] text-muted">{subtitle}</p>}
    </div>
  );
}

export function AuthFooter({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-center text-sm text-muted">{children}</p>;
}
