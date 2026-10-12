import Link from "next/link";
import { HELP_COPY } from "@/lib/copy/help";
import type { SocialHandle } from "@/lib/feedback/config-schema";
import { SocialLinks } from "./social-links";

const F = HELP_COPY.footer;
const LINKS = [
  { href: "/help", label: F.help },
  { href: "/terms", label: F.terms },
  { href: "/privacy", label: F.privacy },
  { href: "/help/contact", label: F.contact },
  { href: "/status", label: F.status },
];

export function SiteFooter({ handles = [] }: { handles?: SocialHandle[] }) {
  return (
    <footer className="border-t border-line px-4 py-5 pb-24 sm:px-6 sm:pb-5">
      <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-0 text-xs sm:gap-y-2 text-muted">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center hover:text-ink hover:underline sm:min-h-0">
            {l.label}
          </Link>
        ))}
      </nav>
      <SocialLinks handles={handles} variant="footer" />
    </footer>
  );
}
