import Link from "next/link";
import { requireAdmin } from "@/lib/admin/access";
import { ADMIN_COPY } from "@/lib/copy/admin";

const A = ADMIN_COPY;

const linkClass = "rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-muted transition-colors hover:border-line-strong hover:text-ink";

export const metadata = { title: A.title, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">{A.title}</h1>
      <nav aria-label={A.title} className="mt-4 flex flex-wrap gap-2">
        <Link href="/admin/groups" className={linkClass}>
          {A.nav.groups}
        </Link>
        <Link href="/admin/ledger" className={linkClass}>
          {A.nav.ledger}
        </Link>
        <Link href="/admin/config" className={linkClass}>
          {A.nav.config}
        </Link>
      </nav>
      <div className="mt-6">{children}</div>
    </div>
  );
}
