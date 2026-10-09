import Link from "next/link";
import { APP_NAME } from "@/lib/copy";
import { cx } from "./ui";

/** The Libresci mark: an open book (Ink and Teal pages) with the reader's dot above. Theme-aware colours. */
export function LogoMark({ className = "h-7 w-auto" }: { className?: string }) {
  return (
    <svg viewBox="66 60 472 386" className={className} aria-hidden="true" focusable="false">
      <circle cx="302.5" cy="108" r="39" className="fill-brand-ink" />
      <path d="M77 187Q190 168 290 232V437Q190 368 77 385Z" className="fill-brand-ink" />
      <path d="M528 187Q415 168 315 232V437Q415 368 528 385Z" className="fill-brand-teal" />
    </svg>
  );
}

/** "libresci" set in Fraunces 600: "libre" in Ink, "sci" in Teal (white and Mint on dark). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx("font-display text-[1.375rem] font-semibold leading-none tracking-[-0.01em]", className)}>
      <span className="text-brand-ink">libre</span>
      <span className="text-brand-teal">sci</span>
    </span>
  );
}

export function Logo({ href = "/", className, markOnly = false }: { href?: string; className?: string; markOnly?: boolean }) {
  return (
    <Link href={href} aria-label={`${APP_NAME} home`} className={cx("inline-flex items-center gap-2 rounded-lg", className)}>
      <LogoMark className="h-6 w-auto" />
      {!markOnly && <Wordmark />}
    </Link>
  );
}
