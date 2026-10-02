import Link from "next/link";
import { HomeSearch } from "@/components/home-search";
import { ClockIcon } from "@/components/icons";
import { getTrendingTopics } from "@/lib/academic/trending";
import { HOME_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { plural, relativeDay } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Home" };

export default async function HomePage() {
  // Not awaited: the chips stream in, so a slow or failed OpenAlex call never blocks the page.
  const trending = getTrendingTopics();
  const user = await getCurrentUser();
  const recent = user
    ? await db.project.findMany({
        where: { userId: user.id },
        orderBy: { updatedAt: "desc" },
        take: 6,
        select: { id: true, title: true, updatedAt: true, _count: { select: { savedPapers: true } } },
      })
    : [];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-20 pt-[12vh] sm:px-6">
      <h1 className="text-balance text-center text-3xl font-bold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">
        {HOME_COPY.heading}
      </h1>

      <div className="mt-9">
        <HomeSearch trending={trending} />
      </div>

      {user && (
        <section className="mt-14">
          <h2 className="px-1 text-xs font-semibold text-faint">{HOME_COPY.recentTitle}</h2>
          {recent.length === 0 ? (
            <p className="mt-3 px-1 text-sm text-muted">{HOME_COPY.emptyRecent}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {recent.map((project) => (
                <li key={project.id}>
                  <Link
                    href={`/projects/${project.id}`}
                    className="-mx-2 flex items-center gap-3 rounded-lg px-3 py-3.5 text-sm transition-colors hover:bg-sunken"
                  >
                    <ClockIcon className="size-4 shrink-0 text-faint" />
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{project.title}</span>
                    <span className="hidden w-24 shrink-0 text-right text-xs text-muted sm:block">
                      {plural(project._count.savedPapers, "source")}
                    </span>
                    <span className="w-20 shrink-0 text-right text-xs text-faint">{relativeDay(project.updatedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
