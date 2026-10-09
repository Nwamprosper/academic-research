import { cookies } from "next/headers";
import { Suspense } from "react";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { AcceptanceGate } from "@/components/acceptance-gate";
import { ChatWidget } from "@/components/chat/chat-widget";
import { isEnabled } from "@/lib/flags";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { userAcceptance } from "@/lib/legal/consent";
import { getActiveBanner } from "@/lib/banner";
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
import { getFeedbackConfig } from "@/lib/feedback/config";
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
  const [user, projects, hiddenProjects, cookieStore, wallet, packages, banner, chatOn, feedback] = await Promise.all([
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
    getActiveBanner(),
    isEnabled("chatAssistant"),
    getFeedbackConfig(),
  ]);
  const region = user?.region === "INTL" ? "INTL" : "NG";
  const acceptance = user ? await userAcceptance(user.id).catch(() => null) : null;
  const facts = acceptance?.pending.length ? await loadHelpFacts().catch(() => ({})) : {};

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
      banner={banner}
      socialHandles={feedback.socialHandles}
      overlay={
        <>
          {acceptance?.pending.length ? (
            <AcceptanceGate
              reaccept={acceptance.reaccept}
              pending={acceptance.pending.map((d) => ({ type: d.type === "privacy" ? "privacy" : "terms", version: d.version, summary: fillFacts(d.summary, facts) }))}
            />
          ) : null}
          {chatOn && (
            <Suspense fallback={null}>
              <ChatWidget userName={user ? formatName(user.name) || null : null} />
            </Suspense>
          )}
        </>
      }
    >
      {children}
    </AppShell>
  );
}
