import { after } from "next/server";
import { AdminKeepAlive, AdminMobileNav, AdminSideNav, AlertBell } from "@/components/admin/shell";
import { SearchIcon } from "@/components/icons";
import { requireAdmin } from "@/lib/admin/access";
import { maybeRunAlertChecks } from "@/lib/admin/alerts";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";

const A = ADMIN_COPY;

export const metadata = { title: A.title, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  after(maybeRunAlertChecks);
  const openAlerts = await db.adminAlert.count({ where: { status: "open" } }).catch(() => 0);
  return (
    <div className="mx-auto flex w-full max-w-7xl gap-6 px-3 pb-16 pt-4 sm:px-6">
      <AdminKeepAlive />
      <AdminSideNav />
      <div className="min-w-0 flex-1">
        <header className="mb-5 flex items-center gap-2">
          <AdminMobileNav />
          <form method="get" action="/admin/search" role="search" className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              name="q"
              type="search"
              placeholder={A.searchPlaceholder}
              aria-label={A.searchPlaceholder}
              className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
            />
          </form>
          <AlertBell count={openAlerts} />
        </header>
        {children}
      </div>
    </div>
  );
}
