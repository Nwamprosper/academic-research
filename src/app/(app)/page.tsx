import { HomeGreeting } from "@/components/home-greeting";
import { HomeSearch } from "@/components/home-search";
import { RecentTopics, type RecentTopic } from "@/components/recent-topics";
import { getTrendingByCountry } from "@/lib/academic/trending";
import { getPlanConfig } from "@/lib/billing/config";
import type { WorkType } from "@/lib/work-types";
import { HOME_COPY } from "@/lib/copy";
import { TRENDING_COPY } from "@/lib/copy/trending";
import { db } from "@/lib/db";
import { relativeDay } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { firstName } from "@/lib/welcome";

export const metadata = { title: "Home" };

const RECENT_LIMIT = 6;
const GUIDED_TYPES: WorkType[] = ["it-report", "presentation"];

export default async function HomePage() {
  // Not awaited: the chips stream in, so a slow or failed OpenAlex call never blocks the page.
  const trending = getTrendingByCountry(TRENDING_COPY.worldwide);
  const user = await getCurrentUser();
  const recentSelect = {
    id: true,
    title: true,
    updatedAt: true,
    pinnedAt: true,
    hiddenAt: true,
    _count: { select: { savedPapers: true } },
  } as const;
  // `recent` stays ordered by activity; pinned projects are fetched separately and listed first.
  const [recent, pinned] = user
    ? await Promise.all([
        db.project.findMany({
          where: { userId: user.id, hiddenAt: null },
          orderBy: { updatedAt: "desc" },
          take: RECENT_LIMIT,
          select: recentSelect,
        }),
        db.project.findMany({
          where: { userId: user.id, hiddenAt: null, pinnedAt: { not: null } },
          orderBy: { pinnedAt: "desc" },
          take: RECENT_LIMIT,
          select: recentSelect,
        }),
      ])
    : [[], []];
  const plan = user ? await getPlanConfig(user.plan) : null;
  const lockedTypes = plan ? GUIDED_TYPES.filter((type) => !plan.documentKinds.includes(type)) : [];
  const recentTopics: RecentTopic[] = [...pinned, ...recent.filter((p) => !p.pinnedAt)].map(({ _count, ...project }) => ({
    ...project,
    sources: HOME_COPY.recentSources(_count.savedPapers),
    when: relativeDay(project.updatedAt),
  }));

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-20 pt-[12vh] sm:px-6">
      {user ? (
        <HomeGreeting name={firstName(user.name)} recentTopic={recent[0]?.title ?? null} />
      ) : (
        <h1 className="text-balance text-center text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">
          {HOME_COPY.heading}
        </h1>
      )}

      <div className="mt-9">
        <HomeSearch trending={trending} lockedTypes={lockedTypes} />
      </div>

      {user && (
        <section className="mt-14">
          <h2 className="px-1 text-xs font-semibold text-faint">{HOME_COPY.recentTitle}</h2>
          <RecentTopics projects={recentTopics} limit={RECENT_LIMIT} empty={HOME_COPY.emptyRecent} />
        </section>
      )}
    </div>
  );
}
