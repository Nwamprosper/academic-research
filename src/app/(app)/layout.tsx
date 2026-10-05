import { cookies } from "next/headers";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { getAllPlans } from "@/lib/billing/config";
import { getWalletSummary } from "@/lib/billing/gate";
import { upgradePlanCards } from "@/lib/billing/plan-features";
import { touchLastSeen } from "@/lib/dashboard/data";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { formatName } from "@/lib/format-name";
import { getCurrentUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const userId = session?.user?.id;
  // Not awaited: the visit is recorded alongside rendering (at most one write per 10 minutes); the home
  // page awaits the same per-request result for "new since your last visit".
  if (userId) touchLastSeen(userId).catch((error) => console.error("Visit not recorded:", (error as Error).message));
  // Projects are filtered by the session's user id, so they can load alongside the user lookup.
  const select = { id: true, title: true, pinnedAt: true, hiddenAt: true, updatedAt: true } as const;
  const [user, projects, hiddenProjects, cookieStore, wallet, plans] = await Promise.all([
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
    userId ? getAllPlans() : [],
  ]);

  return (
    <AppShell
      user={user ? { image: user.image, name: formatName(user.name) || null, plan: user.plan } : null}
      projects={user ? [...projects, ...hiddenProjects] : []}
      initialCollapsed={cookieStore.get("sidebar")?.value === "collapsed"}
      wallet={user ? wallet : null}
      unverifiedEmail={user && !user.emailVerified ? user.email : null}
      verifyEmailReady={emailConfigured() || process.env.NODE_ENV !== "production"}
      upgradePlans={user ? upgradePlanCards(plans) : []}
    >
      {children}
    </AppShell>
  );
}
