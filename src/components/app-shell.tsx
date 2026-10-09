"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";
import type { UpgradePlanCard } from "@/lib/billing/plan-features";
import type { WalletSummary } from "@/lib/billing/types";
import { CoinMeter } from "./coin-meter";
import { DisplayMenu } from "./display-menu";
import { HeaderGreeting } from "./header-greeting";
import type { ActiveBanner } from "@/lib/banner";
import type { SocialHandle } from "@/lib/feedback/config-schema";
import { HELP_COPY } from "@/lib/copy/help";
import { HelpCircleIcon, HomeIcon, MenuIcon, PanelLeftIcon, PlusIcon, XIcon } from "./icons";
import { SiteBanner } from "./site-banner";
import { SiteFooter } from "./site-footer";
import { Logo } from "./logo";
import { LowCoinReminder } from "./low-coin-reminder";
import { PlanBanner, type PlanNotice } from "./plan-banner";
import { ProjectMenuProvider } from "./project-menu";
import { SidebarProjects, type SidebarProject } from "./sidebar-projects";
import { ThemeToggle } from "./theme-toggle";
import { cx } from "./ui";
import { UpgradeProvider } from "./upgrade-prompt";
import { UserMenu, type MenuUser } from "./user-menu";
import { VerifyEmailBanner } from "./verify-email-banner";

export type { SidebarProject };

function persistCollapsed(collapsed: boolean) {
  document.cookie = `sidebar=${collapsed ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
}

export function AppShell({
  user,
  projects,
  initialCollapsed,
  wallet,
  unverifiedEmail,
  verifyEmailReady = true,
  upgradePlans = [],
  checkout = false,
  planNotice = null,
  banner = null,
  overlay = null,
  socialHandles = [],
  children,
}: {
  /** Official social handles for the footer (admin settings). */
  socialHandles?: SocialHandle[];
  /** Known-issues banner from the admin area. */
  banner?: ActiveBanner | null;
  /** Rendered above everything (the chat launcher and the acceptance gate). */
  overlay?: ReactNode;
  user: MenuUser;
  projects: SidebarProject[];
  initialCollapsed: boolean;
  wallet: WalletSummary | null;
  /** Set for signed-in users whose email address is not verified yet. */
  unverifiedEmail: string | null;
  /** False when the server cannot send verification emails (no email provider in production). */
  verifyEmailReady?: boolean;
  /** Paid plans for the upgrade screen. */
  upgradePlans?: UpgradePlanCard[];
  /** A payment provider is configured, so upgrade buttons open checkout. */
  checkout?: boolean;
  /** Failed renewal or ended plan. */
  planNotice?: PlanNotice | null;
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
    <UpgradeProvider plans={upgradePlans} checkout={checkout}>
    <ProjectMenuProvider>
    <div className="flex min-h-dvh">
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-overlay lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside
        onClick={closeOnNavigate}
        className={cx(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-sidebar transition-transform duration-200",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 lg:transition-[margin]",
          collapsed && "lg:-ml-64",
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
            <XIcon className="size-4 lg:hidden" />
            <PanelLeftIcon className="hidden size-4.5 lg:block" />
          </button>
        </div>

        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 px-3">
          <Link href="/" className={navItem(pathname === "/")} aria-current={pathname === "/" ? "page" : undefined}>
            <HomeIcon className="size-4" />
            Home
          </Link>
          <Link href="/#home-search" className={navItem(false)}>
            <PlusIcon className="size-4" strokeWidth={2.2} />
            New project
          </Link>
          <Link href="/help" className={navItem(pathname.startsWith("/help"))} aria-current={pathname.startsWith("/help") ? "page" : undefined}>
            <HelpCircleIcon className="size-4" />
            {HELP_COPY.navHelp}
          </Link>
          {/* Phones: the top bar keeps only the coin pill, so display and theme live here. */}
          <div className="mt-3 flex items-center gap-2 px-1 sm:hidden">
            <DisplayMenu align="left" />
            <ThemeToggle />
          </div>

          {user && (
            <>
              <p className="mb-1 mt-6 px-2.5 text-xs font-semibold text-faint">Projects</p>
              <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-4">
                <SidebarProjects projects={projects} pathname={pathname} />
              </div>
            </>
          )}
        </nav>

        <div className="border-t border-line p-3">
          <UserMenu user={user} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-canvas/85 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink lg:hidden"
              aria-label="Open sidebar"
            >
              <MenuIcon className="size-5" />
            </button>
            {collapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                className="hidden size-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink lg:grid"
                aria-label="Expand sidebar"
              >
                <PanelLeftIcon className="size-4.5" />
              </button>
            )}
            {user && pathname === "/" && <HeaderGreeting name={user.name} />}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {wallet && <CoinMeter initial={wallet} />}
            <div className="hidden items-center gap-2 sm:flex">
              <DisplayMenu />
              <ThemeToggle />
            </div>
          </div>
        </header>
        {banner && <SiteBanner banner={banner} />}
        {planNotice && <PlanBanner notice={planNotice} />}
        {unverifiedEmail && <VerifyEmailBanner email={unverifiedEmail} canSend={verifyEmailReady} />}
        {wallet && <LowCoinReminder initial={wallet} />}
        <main className="flex-1">{children}</main>
        <SiteFooter handles={socialHandles} />
      </div>
    </div>
    {overlay}
    </ProjectMenuProvider>
    </UpgradeProvider>
  );
}
