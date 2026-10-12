import Link from "next/link";
import { Suspense } from "react";
import { CardBodySkeleton, DashboardCard } from "@/components/dashboard/dashboard-card";
import { DiscoverBody, PopularBody, SinceVisitBody, SinceVisitCount } from "@/components/dashboard/card-bodies";
import { CardTabs } from "@/components/dashboard/card-tabs";
import { DashboardRefresh } from "@/components/dashboard/dashboard-refresh";
import { OwnedPackages } from "@/components/dashboard/owned-packages";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { HomeGreeting } from "@/components/home-greeting";
import { HomeSearch } from "@/components/home-search";
import { RecentTopics } from "@/components/recent-topics";
import { buttonClass } from "@/components/ui";
import { getEmergingResearch } from "@/lib/academic/recent-research";
import { getTrendingByCountry } from "@/lib/academic/trending";
import { getPlanConfig } from "@/lib/billing/config";
import { HOME_COPY } from "@/lib/copy";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { TRENDING_COPY } from "@/lib/copy/trending";
import { getNewSinceVisit, getPopularTopics, getRecentProjects, type SinceVisitResult } from "@/lib/dashboard/data";
import { getFeedbackConfig } from "@/lib/feedback/config";
import { jsonLdText, organizationJsonLd } from "@/lib/seo/organization";
import { getCurrentUser } from "@/lib/session";
import { lockedWorkTypes } from "@/lib/billing/locks";
import { firstName } from "@/lib/welcome";

export const metadata = { title: "Home" };

const PICK_UP_LIMIT = 3;

export default async function HomePage() {
  // Public sources start before anything is awaited; each card awaits its own promise inside Suspense,
  // so a slow or failed source never blocks the page or another card.
  const trending = getTrendingByCountry(TRENDING_COPY.worldwide);
  const emerging = getEmergingResearch();
  const [user, feedback] = await Promise.all([getCurrentUser(), getFeedbackConfig()]);
  const organization = jsonLdText(organizationJsonLd(process.env.APP_URL?.trim() || "https://libresci.com", feedback.socialHandles, feedback.supportHours));
  const popular = user ? getPopularTopics(user.id).catch(() => null) : null;
  const sinceVisit = user ? getNewSinceVisit(user.id).catch((): SinceVisitResult => ({ state: "unavailable" })) : null;
  const [recent, plan] = user ? await Promise.all([getRecentProjects(user.id), getPlanConfig(user.plan)]) : [null, null];
  const lockedTypes = plan ? lockedWorkTypes(plan) : [];
  const latest = recent?.byActivity[0] ?? null;

  return (
    <div className="relative isolate min-h-[calc(100dvh-4rem)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: organization }} />
      {/* Starts under the translucent header so the tint has no seam. */}
      <div aria-hidden="true" className="dashboard-backdrop pointer-events-none absolute inset-x-0 -top-16 bottom-0 -z-10" />

      <div className={user ? "mx-auto w-full max-w-2xl px-4 pt-2 sm:px-6 sm:pt-[7vh]" : "mx-auto w-full max-w-2xl px-4 pt-[5vh] sm:px-6 sm:pt-[7vh]"}>
        {user ? (
          // Phones show the greeting in the top bar; the heading stays for screen readers.
          <div className="sr-only sm:not-sr-only">
            <HomeGreeting name={firstName(user.name)} recentTopic={latest?.title ?? null} />
          </div>
        ) : (
          <h1 className="text-balance text-center text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">{HOME_COPY.heading}</h1>
        )}
        <div className={user ? "sm:mt-6" : "mt-6"}>
          <HomeSearch lockedTypes={lockedTypes} />
        </div>
        {user && !latest && (
          <div className="mt-6 rounded-2xl border border-accent/20 bg-accent-soft p-5">
            <h2 className="font-display text-[length:var(--text-h3)] font-semibold leading-[var(--text-h3-leading)] text-ink">{DASHBOARD_COPY.firstVisit.title}</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
              {DASHBOARD_COPY.firstVisit.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/research" className={buttonClass("primary", "lg")}>
                {DASHBOARD_COPY.firstVisit.research}
              </Link>
              <Link href="/write" className={buttonClass("secondary", "lg")}>
                {DASHBOARD_COPY.firstVisit.write}
              </Link>
            </div>
          </div>
        )}
        {user && (
          <div className="sm:mt-1">
            <QuickActions lockedTypes={lockedTypes} latest={latest && { id: latest.id, title: latest.title, meta: `${latest.when} · ${latest.sources}` }} />
            <Suspense fallback={null}>
              <OwnedPackages userId={user.id} />
            </Suspense>
          </div>
        )}
      </div>

      <div role="region" aria-label={DASHBOARD_COPY.regionLabel} className="mx-auto mt-5 grid w-full max-w-3xl grid-cols-1 gap-3 px-4 pb-12 sm:mt-8 sm:gap-4 sm:px-6 sm:pb-16 md:grid-cols-2">
        {recent && (
          <DashboardCard id="pick-up" tone="violet" title={DASHBOARD_COPY.pickUp.title} header={false} index={0}>
            <CardTabs
              title={DASHBOARD_COPY.pickUp.title}
              headingId="pick-up-title"
              label={DASHBOARD_COPY.pickUp.tabsLabel}
              tabs={[
                {
                  id: "recent",
                  label: DASHBOARD_COPY.pickUp.recent,
                  content: <RecentTopics projects={recent.listed} limit={PICK_UP_LIMIT} empty={DASHBOARD_COPY.recent.empty} compact />,
                },
                ...(popular
                  ? [
                      {
                        id: "popular",
                        label: DASHBOARD_COPY.pickUp.mostSearched,
                        content: (
                          <Suspense fallback={<CardBodySkeleton rows={3} />}>
                            <PopularBody data={popular} />
                          </Suspense>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </DashboardCard>
        )}

        {sinceVisit && (
          <DashboardCard
            id="since-visit"
            tone="rose"
            title={DASHBOARD_COPY.sinceVisit.title}
            index={1}
            action={
              <Suspense fallback={null}>
                <SinceVisitCount data={sinceVisit} />
              </Suspense>
            }
          >
            <Suspense fallback={<CardBodySkeleton rows={2} />}>
              <SinceVisitBody data={sinceVisit} />
            </Suspense>
          </DashboardCard>
        )}

        <DashboardCard id="discover" tone="sky" title={DASHBOARD_COPY.discover.title} header={false} index={2} className="md:col-span-2">
          <Suspense fallback={<CardBodySkeleton rows={2} />}>
            <DiscoverBody headingId="discover-title" emerging={emerging} trending={trending} />
          </Suspense>
        </DashboardCard>
      </div>

      {user && <DashboardRefresh />}
    </div>
  );
}
