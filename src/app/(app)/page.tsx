import { Fragment, Suspense, type ReactNode } from "react";
import { CardBodySkeleton, DashboardCard } from "@/components/dashboard/dashboard-card";
import { EmergingBody, PopularBody, SinceVisitBody, TrendingBody } from "@/components/dashboard/card-bodies";
import { DashboardRefresh } from "@/components/dashboard/dashboard-refresh";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { HomeGreeting } from "@/components/home-greeting";
import { HomeSearch } from "@/components/home-search";
import { BarChartIcon, BellIcon, BookOpenIcon, ClockIcon, CompassIcon, GlobeIcon } from "@/components/icons";
import { RecentTopics } from "@/components/recent-topics";
import { getEmergingResearch } from "@/lib/academic/recent-research";
import { getTrendingByCountry } from "@/lib/academic/trending";
import { getPlanConfig } from "@/lib/billing/config";
import { HOME_COPY } from "@/lib/copy";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { TRENDING_COPY } from "@/lib/copy/trending";
import { getNewSinceVisit, getPopularTopics, getRecentProjects, RECENT_LIMIT, type SinceVisitResult } from "@/lib/dashboard/data";
import { dashboardLayout, enterIndex, type DashboardCardId } from "@/lib/dashboard/layout";
import { getCurrentUser } from "@/lib/session";
import type { WorkType } from "@/lib/work-types";
import { firstName } from "@/lib/welcome";

export const metadata = { title: "Home" };

const GUIDED_TYPES: WorkType[] = ["it-report", "presentation"];

export default async function HomePage() {
  // Public sources start before anything is awaited; each card awaits its own promise inside Suspense,
  // so a slow or failed source never blocks the page or another card.
  const trending = getTrendingByCountry(TRENDING_COPY.worldwide);
  const emerging = getEmergingResearch();
  const user = await getCurrentUser();
  const popular = user ? getPopularTopics(user.id).catch(() => null) : null;
  const sinceVisit = user
    ? getNewSinceVisit(user.id).catch((): SinceVisitResult => ({ state: "unavailable" }))
    : null;
  const [recent, plan] = user ? await Promise.all([getRecentProjects(user.id), getPlanConfig(user.plan)]) : [null, null];
  const lockedTypes = plan ? GUIDED_TYPES.filter((type) => !plan.documentKinds.includes(type)) : [];
  const layout = dashboardLayout(Boolean(user));
  const latest = recent?.byActivity[0] ?? null;

  const cards: Record<DashboardCardId, (className: string, index: number) => ReactNode> = {
    "since-visit": (className, index) =>
      sinceVisit && (
        <DashboardCard id="since-visit" tone="rose" icon={<BellIcon />} title={DASHBOARD_COPY.sinceVisit.title} index={index} className={className}>
          <Suspense fallback={<CardBodySkeleton rows={3} />}>
            <SinceVisitBody data={sinceVisit} />
          </Suspense>
        </DashboardCard>
      ),
    recent: (className, index) =>
      recent && (
        <DashboardCard
          id="recent"
          tone="violet"
          icon={<ClockIcon />}
          title={DASHBOARD_COPY.recent.title}
          subtitle={DASHBOARD_COPY.recent.subtitle}
          index={index}
          className={className}
        >
          <RecentTopics projects={recent.listed} limit={RECENT_LIMIT} empty={DASHBOARD_COPY.recent.empty} compact />
        </DashboardCard>
      ),
    trending: (className, index) => (
      <DashboardCard
        id="trending"
        tone="teal"
        icon={<GlobeIcon />}
        title={DASHBOARD_COPY.trending.title}
        subtitle={DASHBOARD_COPY.trending.subtitle}
        index={index}
        className={className}
      >
        <Suspense fallback={<CardBodySkeleton pills />}>
          <TrendingBody data={trending} />
        </Suspense>
      </DashboardCard>
    ),
    popular: (className, index) =>
      popular && (
        <DashboardCard id="popular" tone="amber" icon={<BarChartIcon />} title={DASHBOARD_COPY.popular.title} index={index} className={className}>
          <Suspense fallback={<CardBodySkeleton rows={4} />}>
            <PopularBody data={popular} />
          </Suspense>
        </DashboardCard>
      ),
    emerging: (className, index) => (
      <DashboardCard
        id="emerging"
        tone="sky"
        icon={<BookOpenIcon />}
        title={DASHBOARD_COPY.emerging.title}
        subtitle={DASHBOARD_COPY.emerging.subtitle}
        index={index}
        className={className}
      >
        <Suspense fallback={<CardBodySkeleton rows={2} />}>
          <EmergingBody data={emerging} />
        </Suspense>
      </DashboardCard>
    ),
    quick: (className, index) =>
      user && (
        <DashboardCard id="quick" tone="indigo" icon={<CompassIcon />} title={DASHBOARD_COPY.quick.title} index={index} className={className}>
          <QuickActions lockedTypes={lockedTypes} latest={latest && { id: latest.id, title: latest.title }} />
        </DashboardCard>
      ),
  };

  return (
    <div className="relative isolate min-h-[calc(100dvh-4rem)]">
      {/* Starts under the translucent header so the tint has no seam. */}
      <div aria-hidden="true" className="dashboard-backdrop pointer-events-none absolute inset-x-0 -top-16 bottom-0 -z-10" />

      <div className="mx-auto w-full max-w-2xl px-4 pt-[7vh] sm:px-6 sm:pt-[9vh]">
        {user ? (
          <HomeGreeting name={firstName(user.name)} recentTopic={latest?.title ?? null} />
        ) : (
          <h1 className="text-balance text-center text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">
            {HOME_COPY.heading}
          </h1>
        )}
        <div className="mt-8">
          <HomeSearch lockedTypes={lockedTypes} />
        </div>
      </div>

      <div
        role="region"
        aria-label={DASHBOARD_COPY.regionLabel}
        className="mx-auto mt-4 grid w-full max-w-6xl grid-flow-row-dense grid-cols-1 gap-4 px-4 pb-16 sm:px-6 md:grid-cols-2 xl:grid-cols-4 xl:gap-5"
      >
        {layout.map((card) => (
          <Fragment key={card.id}>{cards[card.id](card.className, enterIndex(layout, card.id))}</Fragment>
        ))}
      </div>

      {user && <DashboardRefresh />}
    </div>
  );
}
