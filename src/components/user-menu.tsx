"use client";

import Link from "next/link";
import { logoutAction } from "@/lib/actions/auth";
import { LogOutIcon, UserIcon } from "./icons";
import { buttonClass } from "./ui";
import { useDismiss } from "./use-dismiss";

export type MenuUser = { image: string | null } | null;

export function UserMenu({ user }: { user: MenuUser }) {
  const { open, setOpen, ref } = useDismiss();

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
        aria-label="Account menu"
        className="grid size-9 place-items-center overflow-hidden rounded-full bg-accent-soft text-accent-ink ring-1 ring-line transition hover:ring-line-strong"
      >
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- provider avatars come from arbitrary hosts
          <img src={user.image} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <UserIcon className="size-4.5" />
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="animate-fade-up absolute bottom-full left-0 z-50 mb-2 w-48 rounded-xl border border-line bg-surface p-1.5 shadow-pop"
        >
          <Link href="/account" role="menuitem" className={item} onClick={() => setOpen(false)}>
            <UserIcon className="size-4 text-muted" />
            Account
          </Link>
          <form action={logoutAction}>
            <button type="submit" role="menuitem" className={item}>
              <LogOutIcon className="size-4 text-muted" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
