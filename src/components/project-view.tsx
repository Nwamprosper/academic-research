import { redirect } from "next/navigation";
import type { Paper } from "@/generated/prisma/client";
import { filtersSummary, hasFilters, storedSearchFilters } from "@/lib/academic/filters";
import { OUTPUT_COPY, PROJECT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { relativeDay } from "@/lib/format";
import { outputKindOf } from "@/lib/generation/types";
import { requireUser } from "@/lib/session";
import { formatAuthors } from "./paper-meta";
import type { OutputItem } from "./project-outputs";
import { ProjectActiveFilters, ProjectToolbar, type HistoryEntry } from "./project-toolbar";
import { ProjectWorkspace, type PaperItem, type PickItem } from "./project-workspace";

function toPaperItem(paper: Paper): PaperItem {
  return {
    id: paper.id,
    title: paper.title,
    authors: formatAuthors(paper.authors, 6),
    year: paper.year,
    venue: paper.venue,
    abstract: paper.abstract,
    isOpenAccess: paper.isOpenAccess,
    oaPdfUrl: paper.isOpenAccess ? paper.oaPdfUrl : null,
  };
}

function toPickItem(paper: Paper): PickItem {
  return { id: paper.id, title: paper.title, authors: formatAuthors(paper.authors, 2), year: paper.year };
}

/** Shared by the project page (latest search) and the stored-search page (a specific one). */
export async function ProjectView({ projectId, searchId }: { projectId: string; searchId?: string }) {
  const user = await requireUser();
  const project = await db.project.findFirst({
    where: { id: projectId, userId: user.id },
    include: {
      searches: {
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, createdAt: true, yearFrom: true, yearTo: true, openAccessOnly: true, filters: true },
      },
      savedPapers: { orderBy: { createdAt: "desc" }, include: { paper: true } },
      generations: {
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: { id: true, task: true, format: true, question: true, status: true, createdAt: true },
      },
    },
  });
  if (!project) redirect("/");
  const { searches, savedPapers: saved, generations } = project;
  const outputs: OutputItem[] = generations.map((g) => {
    const kind = outputKindOf(g.task);
    const when = `${relativeDay(g.createdAt)}, ${g.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
    return {
      id: g.id,
      title: kind === "qa" && g.question ? g.question : OUTPUT_COPY.titles[kind],
      meta: [g.format ? OUTPUT_COPY.formatLabel[g.format] : null, when].filter(Boolean).join(" · "),
      status: g.status,
    };
  });

  const currentId = searchId ?? searches[0]?.id;
  if (searchId && !searches.some((s) => s.id === searchId)) redirect(`/projects/${project.id}`);

  const search = currentId
    ? await db.search.findFirst({
        where: { id: currentId, projectId: project.id, userId: user.id },
        include: { hits: { orderBy: { rank: "asc" }, include: { paper: true } } },
      })
    : null;
  const filters = search ? storedSearchFilters(search) : null;

  const papers = search?.hits.map((hit) => toPaperItem(hit.paper)) ?? [];
  const openAccess = papers.filter((p) => p.isOpenAccess).length;
  const history: HistoryEntry[] = searches.map((s) => ({
    id: s.id,
    label: `${relativeDay(s.createdAt)}, ${s.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
    filters: filtersSummary(storedSearchFilters(s)),
  }));

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-10">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{project.title}</h1>
          {search && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <span>
                {search.totalResults != null && search.totalResults > papers.length
                  ? PROJECT_COPY.topResults(papers.length, search.totalResults)
                  : PROJECT_COPY.results(papers.length)}
              </span>
              <span className="text-faint">·</span>
              <span>{PROJECT_COPY.openAccess(openAccess)}</span>
              <span className="text-faint">·</span>
              <span>{relativeDay(search.createdAt)}</span>
            </div>
          )}
        </div>
        <ProjectToolbar
          key={search?.id ?? "none"}
          projectId={project.id}
          title={project.title}
          history={history}
          currentSearchId={search?.id ?? null}
          filters={filters}
        />
      </header>

      {search && filters && hasFilters(filters) && (
        <div className="mt-4">
          <ProjectActiveFilters key={search.id} projectId={project.id} filters={filters} />
        </div>
      )}

      <ProjectWorkspace
        key={search?.id ?? "none"}
        projectId={project.id}
        papers={papers}
        initialPicks={saved.map((s) => toPickItem(s.paper))}
        outputs={outputs}
        state={!search ? "no-search" : papers.length === 0 ? "no-results" : "results"}
        filtered={Boolean(filters && hasFilters(filters))}
      />
    </div>
  );
}
