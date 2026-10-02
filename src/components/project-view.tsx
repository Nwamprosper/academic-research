import { redirect } from "next/navigation";
import type { Paper } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { plural, relativeDay } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { formatAuthors } from "./paper-meta";
import { ProjectToolbar, type HistoryEntry } from "./project-toolbar";
import { ProjectWorkspace, type PaperItem, type PickItem } from "./project-workspace";
import { Badge } from "./ui";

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

function filterLabel(search: { yearFrom: number | null; yearTo: number | null; openAccessOnly: boolean }) {
  const parts = [];
  if (search.yearFrom || search.yearTo) parts.push(`${search.yearFrom ?? "…"}–${search.yearTo ?? "…"}`);
  if (search.openAccessOnly) parts.push("Open access only");
  return parts;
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
        select: { id: true, createdAt: true, yearFrom: true, yearTo: true, openAccessOnly: true },
      },
      savedPapers: { orderBy: { createdAt: "desc" }, include: { paper: true } },
    },
  });
  if (!project) redirect("/");
  const { searches, savedPapers: saved } = project;

  const currentId = searchId ?? searches[0]?.id;
  if (searchId && !searches.some((s) => s.id === searchId)) redirect(`/projects/${project.id}`);

  const search = currentId
    ? await db.search.findFirst({
        where: { id: currentId, projectId: project.id, userId: user.id },
        include: { hits: { orderBy: { rank: "asc" }, include: { paper: true } } },
      })
    : null;

  const papers = search?.hits.map((hit) => toPaperItem(hit.paper)) ?? [];
  const openAccess = papers.filter((p) => p.isOpenAccess).length;
  const history: HistoryEntry[] = searches.map((s) => ({
    id: s.id,
    label: `${relativeDay(s.createdAt)}, ${s.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
    filters: filterLabel(s).join(" · "),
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
                  ? `Top ${papers.length} of ${search.totalResults.toLocaleString()} papers`
                  : plural(papers.length, "paper")}
              </span>
              <span className="text-faint">·</span>
              <span>{openAccess} open access</span>
              <span className="text-faint">·</span>
              <span>{relativeDay(search.createdAt)}</span>
              {filterLabel(search).map((label) => (
                <Badge key={label} tone="accent">{label}</Badge>
              ))}
            </div>
          )}
        </div>
        <ProjectToolbar
          projectId={project.id}
          title={project.title}
          history={history}
          currentSearchId={search?.id ?? null}
          hasSearch={Boolean(search)}
        />
      </header>

      <ProjectWorkspace
        key={search?.id ?? "none"}
        projectId={project.id}
        papers={papers}
        initialPicks={saved.map((s) => toPickItem(s.paper))}
        state={!search ? "no-search" : papers.length === 0 ? "no-results" : "results"}
      />
    </div>
  );
}
