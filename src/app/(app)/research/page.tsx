import { Suspense } from "react";
import { CardBodySkeleton, DashboardCard } from "@/components/dashboard/dashboard-card";
import { DiscoverBody } from "@/components/dashboard/card-bodies";
import { HomeSearch } from "@/components/home-search";
import { RecentTopics } from "@/components/recent-topics";
import { PageHeader } from "@/components/ui/page-header";
import { getEmergingResearch } from "@/lib/academic/recent-research";
import { getTrendingByCountry } from "@/lib/academic/trending";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { TRENDING_COPY } from "@/lib/copy/trending";
import { getRecentProjects } from "@/lib/dashboard/data";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Research" };

const RECENT_LIMIT = 5;

/** The Research tab: search by typing or voice, recent searches, and what is trending. Results and filters open on the project page. */
export default async function ResearchPage() {
  const trending = getTrendingByCountry(TRENDING_COPY.worldwide);
  const emerging = getEmergingResearch();
  const user = await getCurrentUser();
  const recent = user ? await getRecentProjects(user.id) : null;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <PageHeader title="Research" subtitle="Search for papers by topic. Type, or tap the microphone and speak." />
      <HomeSearch hideTypeSelect />
      <div className="mt-6 space-y-4">
        {recent && (
          <DashboardCard id="recent-searches" tone="violet" title={DASHBOARD_COPY.pickUp.recent} index={0}>
            <RecentTopics projects={recent.listed} limit={RECENT_LIMIT} empty={DASHBOARD_COPY.recent.empty} compact />
          </DashboardCard>
        )}
        <DashboardCard id="discover" tone="sky" title={DASHBOARD_COPY.discover.title} header={false} index={1}>
          <Suspense fallback={<CardBodySkeleton rows={2} />}>
            <DiscoverBody headingId="discover-title" emerging={emerging} trending={trending} />
          </Suspense>
        </DashboardCard>
      </div>
    </div>
  );
}
