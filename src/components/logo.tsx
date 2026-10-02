import Link from "next/link";
import { APP_NAME } from "@/lib/copy";

/**
 * Placeholder brand mark. Swap the <svg> for the real logo (or an <Image>) here; every screen uses
 * this component, so nothing else needs to change.
 */
export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-accent" />
      <path
        d="M8 10.5c2.7-1.2 5.3-1 8 1 2.7-2 5.3-2.2 8-1v11c-2.7-1.2-5.3-1-8 1-2.7-2-5.3-2.2-8-1Z M16 11.5v11"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} aria-label={`${APP_NAME} home`} className="inline-flex rounded-lg">
      <LogoMark className={className} />
    </Link>
  );
}
