"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { ADMIN_COPY } from "@/lib/copy/admin";
import {
  AlertIcon,
  BarChartIcon,
  BellIcon,
  BookOpenIcon,
  CoinIcon,
  FileTextIcon,
  HomeIcon,
  MailIcon,
  MenuIcon,
  SearchIcon,
  ShieldIcon,
  SlidersIcon,
  TrendingIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from "../icons";
import { cx } from "../ui";

const A = ADMIN_COPY;

type NavItem = { href: string; label: string; icon: ComponentType<{ className?: string }> };

const SECTIONS: { title: string; items: NavItem[] }[] = [
  { title: "", items: [{ href: "/admin", label: A.nav.overview, icon: HomeIcon }] },
  {
    title: A.navSections.money,
    items: [
      { href: "/admin/orders", label: A.nav.orders, icon: FileTextIcon },
      { href: "/admin/refunds", label: A.nav.refunds, icon: TrendingIcon },
      { href: "/admin/withdrawals", label: A.nav.withdrawals, icon: CoinIcon },
      { href: "/admin/ledger", label: A.nav.ledger, icon: CoinIcon },
      { href: "/admin/margin", label: A.nav.margin, icon: BarChartIcon },
    ],
  },
  {
    title: A.navSections.people,
    items: [
      { href: "/admin/users", label: A.nav.users, icon: UserIcon },
      { href: "/admin/groups", label: A.nav.groups, icon: UsersIcon },
      { href: "/admin/support", label: A.nav.support, icon: MailIcon },
      { href: "/admin/trace", label: A.nav.trace, icon: SearchIcon },
    ],
  },
  {
    title: A.navSections.operations,
    items: [
      { href: "/admin/alerts", label: A.nav.alerts, icon: AlertIcon },
      { href: "/admin/content", label: A.nav.content, icon: BookOpenIcon },
    ],
  },
  {
    title: A.navSections.system,
    items: [
      { href: "/admin/config", label: A.nav.config, icon: SlidersIcon },
      { href: "/admin/settings", label: A.nav.settings, icon: ShieldIcon },
      { href: "/admin/team", label: A.nav.team, icon: ShieldIcon },
      { href: "/admin/team", label: A.nav.team, icon: ShieldIcon },
      { href: "/admin/audit", label: A.nav.audit, icon: FileTextIcon },
    ],
  },
];

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <div className="space-y-4">
      {SECTIONS.map((section) => (
        <div key={section.title || "top"}>
          {section.title && <p className="mb-1 px-3 text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">{section.title}</p>}
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                      active ? "bg-accent-soft font-semibold text-accent-ink" : "text-muted hover:bg-sunken hover:text-ink",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function AdminSideNav() {
  const pathname = usePathname();
  return (
    <nav aria-label={A.title} className="sticky top-4 hidden w-56 shrink-0 self-start lg:block">
      <NavLinks pathname={pathname} />
    </nav>
  );
}

/** Phones: a menu button that opens the navigation as a bottom sheet. */
export function AdminMobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={A.menu}
        className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-ink lg:hidden"
      >
        <MenuIcon className="size-5" />
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        className="m-0 mt-auto max-h-[85vh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 pb-8 text-ink backdrop:bg-black/40 lg:hidden"
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold">{A.menu}</p>
          <button type="button" onClick={() => setOpen(false)} aria-label={A.close} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-sunken">
            <XIcon className="size-4" />
          </button>
        </div>
        <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} />
      </dialog>
    </>
  );
}

export function AlertBell({ count }: { count: number }) {
  return (
    <Link
      href="/admin/alerts"
      aria-label={A.alertsLabel(count)}
      title={A.alertsLabel(count)}
      className="relative grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-ink"
    >
      <BellIcon className="size-5" />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[0.625rem] font-bold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

const PING_GAP_MS = 60_000;

/** Admin activity (navigation, clicks, typing) keeps the two-step sign-in from timing out while in use. */
export function AdminKeepAlive() {
  const pathname = usePathname();
  const last = useRef(0);

  useEffect(() => {
    const ping = () => {
      const now = Date.now();
      if (now - last.current < PING_GAP_MS) return;
      last.current = now;
      fetch("/api/admin/session", { method: "POST" }).catch(() => {});
    };
    ping();
    window.addEventListener("pointerdown", ping);
    window.addEventListener("keydown", ping);
    return () => {
      window.removeEventListener("pointerdown", ping);
      window.removeEventListener("keydown", ping);
    };
  }, [pathname]);

  return null;
}
