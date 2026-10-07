"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PLANS_HREF } from "@/lib/billing/links";
import { WALLET_EVENT, type WalletSummary } from "@/lib/billing/types";
import { ACCOUNT_MENU_COPY } from "@/lib/copy/plans";
import { HELP_COPY } from "@/lib/copy/help";
import { CoinIcon, HelpCircleIcon, LogOutIcon, UserIcon } from "./icons";
import { PlanBadge } from "./plan-badge";
import { SignOutButton } from "./sign-out-button";
import { buttonClass } from "./ui";
import { useDismiss } from "./use-dismiss";

export type MenuUser = { image: string | null; name: string | null; plan: string } | null;

export function UserMenu({ user }: { user: MenuUser }) {
  const { open, setOpen, ref } = useDismiss();
  const [plan, setPlan] = useState(user?.plan ?? "free");
  const [prevUserPlan, setPrevUserPlan] = useState(user?.plan);

  // A plan switch reloads the layout with the new plan; wallet updates carry it too.
  if (user?.plan !== prevUserPlan) {
    setPrevUserPlan(user?.plan);
    if (user?.plan) setPlan(user.plan);
  }
  useEffect(() => {
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<WalletSummary | undefined>).detail;
      if (detail?.plan) setPlan(detail.plan);
    };
    window.addEventListener(WALLET_EVENT, onUpdate);
    return () => window.removeEventListener(WALLET_EVENT, onUpdate);
  }, []);

  if (!user) {
    return (
      <Link href="/login" className={buttonClass("secondary", "sm", "w-full")}>
        <UserIcon className="size-4" />
        Sign in
      </Link>
    );
  }

  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-ink transition-colors hover:bg-sunken";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ACCOUNT_MENU_COPY.label(plan)}
        className="flex w-full items-center gap-2.5 rounded-xl p-1 pr-2 text-left transition-colors hover:bg-sunken"
      >
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft text-accent-ink ring-1 ring-line">
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- provider avatars come from arbitrary hosts
            <img src={user.image} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <UserIcon className="size-4.5" />
          )}
        </span>
        {user.name && <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{user.name}</span>}
        <PlanBadge plan={plan} className={user.name ? undefined : "ml-auto"} />
      </button>

      {open && (
        <div
          role="menu"
          className="animate-fade-up absolute bottom-full left-0 z-50 mb-2 w-52 rounded-xl border border-line bg-surface p-1.5 shadow-pop"
        >
          <Link href="/account" role="menuitem" className={item} onClick={() => setOpen(false)}>
            <UserIcon className="size-4 text-muted" />
            {ACCOUNT_MENU_COPY.account}
          </Link>
          <Link href={PLANS_HREF} role="menuitem" className={item} onClick={() => setOpen(false)}>
            <CoinIcon className="size-4" />
            {ACCOUNT_MENU_COPY.plans}
          </Link>
          <Link href="/help" role="menuitem" className={item} onClick={() => setOpen(false)}>
            <HelpCircleIcon className="size-4 text-muted" />
            {HELP_COPY.navHelp}
          </Link>
          <SignOutButton role="menuitem" className={`${item} disabled:opacity-80`} icon={<LogOutIcon className="size-4 text-muted" />} />
        </div>
      )}
    </div>
  );
}
