"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";
import { DisplayMenu } from "./display-menu";
import { HomeIcon, MenuIcon, PanelLeftIcon, PlusIcon, XIcon } from "./icons";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { cx } from "./ui";
import { UserMenu, type MenuUser } from "./user-menu";

export type SidebarProject = { id: string; title: string };

const DOT_COLORS = ["bg-indigo-400", "bg-emerald-400", "bg-amber-400", "bg-rose-400", "bg-sky-400", "bg-violet-400"];

function dotColor(id: string) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}

function persistCollapsed(collapsed: boolean) {
  document.cookie = `sidebar=${collapsed ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
}

export function AppShell({
  user,
  projects,
  initialCollapsed,
  children,
}: {
  user: MenuUser;
  projects: SidebarProject[];
  initialCollapsed: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  function toggleCollapsed() {
    setCollapsed((v) => {
      persistCollapsed(!v);
      return !v;
    });
  }

  function closeOnNavigate(e: MouseEvent) {
    if ((e.target as HTMLElement).closest("a")) setMobileOpen(false);
  }

  const navItem = (active: boolean) =>
    cx(
      "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
      active ? "bg-accent-soft font-semibold text-accent-ink" : "text-muted hover:bg-sunken hover:text-ink",
    );

  return (
    <div className="flex min-h-dvh">
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-overlay md:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside
        onClick={closeOnNavigate}
        className={cx(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-sidebar transition-transform duration-200",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "md:sticky md:top-0 md:h-dvh md:translate-x-0 md:transition-[margin]",
          collapsed && "md:-ml-64",
        )}
        aria-label="Sidebar"
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Logo />
          <button
            type="button"
            onClick={() => (mobileOpen ? setMobileOpen(false) : toggleCollapsed())}
            className="grid size-8 place-items-center rounded-lg text-faint transition-colors hover:bg-sunken hover:text-ink"
            aria-label="Collapse sidebar"
          >
            <XIcon className="size-4 md:hidden" />
            <PanelLeftIcon className="hidden size-4.5 md:block" />
          </button>
        </div>

        <div className="px-3">
          <Link
            href="/"
            className="flex h-10 items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 text-sm font-semibold text-ink shadow-soft transition-colors hover:border-line-strong"
          >
            <span className="grid size-5 place-items-center rounded-full bg-accent text-white">
              <PlusIcon className="size-3.5" strokeWidth={2.4} />
            </span>
            New project
          </Link>
        </div>

        <nav className="mt-4 flex min-h-0 flex-1 flex-col px-3">
          <Link href="/" className={navItem(pathname === "/")}>
            <HomeIcon className="size-4" />
            Home
          </Link>

          {user && (
            <>
              <p className="mb-1 mt-6 px-2.5 text-xs font-semibold text-faint">Projects</p>
              <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-4">
                {projects.length === 0 ? (
                  <p className="px-2.5 py-1.5 text-xs leading-relaxed text-faint">Topics you search are saved here.</p>
                ) : (
                  <ul className="space-y-0.5">
                    {projects.map((project) => {
                      const active = pathname.startsWith(`/projects/${project.id}`);
                      return (
                        <li key={project.id}>
                          <Link href={`/projects/${project.id}`} className={navItem(active)} title={project.title}>
                            <span className={cx("size-2 shrink-0 rounded-full", dotColor(project.id))} />
                            <span className="truncate">{project.title}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </nav>

        <div className="border-t border-line p-3">
          <UserMenu user={user} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-canvas/85 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink md:hidden"
              aria-label="Open sidebar"
            >
              <MenuIcon className="size-5" />
            </button>
            {collapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                className="hidden size-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink md:grid"
                aria-label="Expand sidebar"
              >
                <PanelLeftIcon className="size-4.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <DisplayMenu />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
