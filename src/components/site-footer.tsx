import Link from "next/link";
import { HELP_COPY } from "@/lib/copy/help";

const F = HELP_COPY.footer;
const LINKS = [
  { href: "/help", label: F.help },
  { href: "/terms", label: F.terms },
  { href: "/privacy", label: F.privacy },
  { href: "/help/contact", label: F.contact },
  { href: "/status", label: F.status },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line px-4 py-5 pb-24 sm:px-6 sm:pb-5">
      <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="hover:text-ink hover:underline">
            {l.label}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
