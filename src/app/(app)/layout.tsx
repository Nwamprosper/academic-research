import { cookies } from "next/headers";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import type { PlanNotice } from "@/components/plan-banner";
import { getPackages } from "@/lib/billing/config";
import { flutterwaveConfigured } from "@/lib/billing/flutterwave/client";
import { formatResetDate } from "@/lib/billing/format";
import { getWalletSummary } from "@/lib/billing/gate";
import { deletionDate } from "@/lib/billing/payment-state";
import { paystackConfigured } from "@/lib/billing/paystack/client";
import { upgradePlanCards } from "@/lib/billing/plan-features";
import { touchLastSeen } from "@/lib/dashboard/data";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { formatName } from "@/lib/format-name";
import { getCurrentUser } from "@/lib/session";

function planNoticeFor(user: { planStatus: string; graceUntil: Date | null; lapsedAt: Date | null }): PlanNotice | null {
  if (user.planStatus === "grace" && user.graceUntil) return { kind: "grace", date: formatResetDate(user.graceUntil.toISOString()) };
  if (user.planStatus === "lapsed" && user.lapsedAt) return { kind: "lapsed", date: formatResetDate(deletionDate(user.lapsedAt).toISOString()) };
  return null;
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const userId = session?.user?.id;
  // Not awaited: the visit is recorded alongside rendering (at most one write per 10 minutes); the home
  // page awaits the same per-request result for "new since your last visit".
  if (userId) touchLastSeen(userId).catch((error) => console.error("Visit not recorded:", (error as Error).message));
  // Projects are filtered by the session's user id, so they can load alongside the user lookup.
  const select = { id: true, title: true, pinnedAt: true, hiddenAt: true, updatedAt: true } as const;
  const [user, projects, hiddenProjects, cookieStore, wallet, packages] = await Promise.all([
    getCurrentUser(),
    userId
      ? db.project.findMany({
          where: { userId, hiddenAt: null },
          orderBy: [{ pinnedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
          take: 50,
          select,
        })
      : [],
    userId
      ? db.project.findMany({ where: { userId, hiddenAt: { not: null } }, orderBy: { hiddenAt: "desc" }, take: 50, select })
      : [],
    cookies(),
    userId ? getWalletSummary(userId).catch(() => null) : null,
    userId ? getPackages() : [],
  ]);
  const region = user?.region === "INTL" ? "INTL" : "NG";

  return (
    <AppShell
      user={user ? { image: user.image, name: formatName(user.name) || null, plan: user.plan } : null}
      projects={user ? [...projects, ...hiddenProjects] : []}
      initialCollapsed={cookieStore.get("sidebar")?.value === "collapsed"}
      wallet={user ? wallet : null}
      unverifiedEmail={user && !user.emailVerified ? user.email : null}
      verifyEmailReady={emailConfigured() || process.env.NODE_ENV !== "production"}
      upgradePlans={user ? upgradePlanCards(packages, region) : []}
      checkout={paystackConfigured() || flutterwaveConfigured()}
      planNotice={user ? planNoticeFor(user) : null}
    >
      {children}
    </AppShell>
  );
}
