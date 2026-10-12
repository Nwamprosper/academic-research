"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { UpgradePlanCard } from "@/lib/billing/plan-features";
import type { WalletSummary } from "@/lib/billing/types";
import { CoinMeter } from "./coin-meter";
import { DisplayMenu } from "./display-menu";
import { HeaderGreeting } from "./header-greeting";
import type { ActiveBanner } from "@/lib/banner";
import type { SocialHandle } from "@/lib/feedback/config-schema";
import { BriefcaseIcon, HomeIcon, PanelLeftIcon, PencilIcon, SearchIcon, UserIcon } from "./icons";
import { SiteBanner } from "./site-banner";
import { SiteFooter } from "./site-footer";
import { Logo } from "./logo";
import { LowCoinReminder } from "./low-coin-reminder";
import { PlanBanner, type PlanNotice } from "./plan-banner";
import { ProjectMenuProvider } from "./project-menu";
import { SidebarProjects, type SidebarProject } from "./sidebar-projects";
import { ThemeToggle } from "./theme-toggle";
import { sendEvent } from "@/lib/analytics/client";
import { cx } from "./ui";
import { CoinCard } from "./ui/coin-card";
import { UpgradeProvider } from "./upgrade-prompt";
import { UserMenu, type MenuUser } from "./user-menu";
import { VerifyEmailBanner } from "./verify-email-banner";

export type { SidebarProject };

type NavItem = { label: string; href: string; icon: (p: { className?: string }) => ReactNode; active: (pathname: string) => boolean };

/** The five tabs, in the same order in the bottom bar, the icon rail and the sidebar. */
const NAV: NavItem[] = [
  { label: "Home", href: "/", icon: HomeIcon, active: (p) => p === "/" },
  { label: "Research", href: "/research", icon: SearchIcon, active: (p) => p.startsWith("/research") },
  { label: "Write", href: "/write", icon: PencilIcon, active: (p) => p.startsWith("/write") || /\/documents\/new/.test(p) },
  { label: "Projects", href: "/projects", icon: BriefcaseIcon, active: (p) => p === "/projects" || (p.startsWith("/projects/") && !/\/documents\/new/.test(p)) },
  { label: "Account", href: "/account", icon: UserIcon, active: (p) => p.startsWith("/account") || p.startsWith("/groups") },
];

/** Guided flows hide the tab bar so the step indicator and one sticky button own the bottom of the screen. */
function hidesTabs(pathname: string) {
  return pathname.startsWith("/checkout") || /\/documents\/new/.test(pathname);
}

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
  function toggleCollapsed() {
    setCollapsed((v) => {
      persistCollapsed(!v);
      return !v;
    });
  }

  const showTabs = !hidesTabs(pathname);

  return (
    <UpgradeProvider plans={upgradePlans} checkout={checkout}>
    <ProjectMenuProvider>
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-pop"
      >
        Skip to content
      </a>
      <aside
        className={cx(
          "sticky top-0 hidden h-dvh w-16 shrink-0 flex-col border-r border-line bg-sidebar min-[600px]:flex lg:w-64 lg:transition-[margin]",
          collapsed && "lg:-ml-64",
        )}
        aria-label="Sidebar"
      >
        <div className="flex h-16 items-center justify-center lg:justify-between lg:px-4">
          <span className="lg:hidden">
            <Logo markOnly />
          </span>
          <span className="hidden lg:inline-flex">
            <Logo />
          </span>
          <button
            type="button"
            onClick={toggleCollapsed}
            className="hidden size-11 place-items-center rounded-lg text-faint transition-colors hover:bg-sunken hover:text-ink lg:grid"
            aria-label="Collapse sidebar"
          >
            <PanelLeftIcon className="size-4.5" />
          </button>
        </div>

        <nav aria-label="Main" className="flex flex-col gap-1 px-2 lg:px-3">
          {NAV.map((item) => {
            const active = item.active(pathname);
            return (
              <Link
                key={item.label}
                href={item.href}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                onClick={() => sendEvent("tab_opened", { tab: item.label })}
                className={cx(
                  "flex min-h-11 items-center justify-center gap-2.5 rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:justify-start lg:px-2.5",
                  active ? "bg-accent-soft font-semibold text-accent-ink" : "text-muted hover:bg-sunken hover:text-ink",
                )}
              >
                <item.icon className="size-5 lg:size-4" />
                <span className="hidden lg:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {user && (
          <div className="mt-6 hidden min-h-0 flex-1 flex-col lg:flex">
            <p className="mb-1 px-5 text-xs font-semibold text-faint">Projects</p>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
              <SidebarProjects projects={projects} pathname={pathname} />
            </div>
          </div>
        )}

        <div className="mt-auto hidden lg:block">
          {wallet && <CoinCard initial={wallet} />}
          <div className="border-t border-line p-3">
            <UserMenu user={user} />
          </div>
        </div>
      </aside>

      <div className={cx("flex min-w-0 flex-1 flex-col", showTabs && "pb-[calc(3.5rem+env(safe-area-inset-bottom))] min-[600px]:pb-0")}>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-canvas/85 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-[600px]:hidden">
              <Logo className="min-h-11" />
            </span>
            {collapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                className="hidden size-11 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink lg:grid"
                aria-label="Expand sidebar"
              >
                <PanelLeftIcon className="size-4.5" />
              </button>
            )}
            {user && pathname === "/" && <HeaderGreeting name={user.name} />}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {wallet && <CoinMeter initial={wallet} />}
            {/* Phones keep the header to the logo and coin pill; display and theme live in Account. */}
            <div className="hidden items-center gap-2 min-[600px]:flex">
              <DisplayMenu />
              <ThemeToggle />
            </div>
          </div>
        </header>
        {banner && <SiteBanner banner={banner} />}
        {planNotice && <PlanBanner notice={planNotice} />}
        {unverifiedEmail && <VerifyEmailBanner email={unverifiedEmail} canSend={verifyEmailReady} />}
        {wallet && <LowCoinReminder initial={wallet} />}
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 focus:outline-none">{children}</main>
        <SiteFooter handles={socialHandles} />
      </div>

      {showTabs && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] min-[600px]:hidden print:hidden"
        >
          {NAV.map((item) => {
            const active = item.active(pathname);
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => sendEvent("tab_opened", { tab: item.label })}
                className={cx(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                  active ? "text-accent-ink" : "text-muted",
                )}
              >
                <item.icon className="size-5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
    {overlay}
    </ProjectMenuProvider>
    </UpgradeProvider>
  );
}
