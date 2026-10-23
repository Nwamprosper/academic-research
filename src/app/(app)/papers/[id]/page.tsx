import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPending } from "@/components/form-pending";
import { ArrowLeftIcon, CheckIcon, PlusIcon } from "@/components/icons";
import { AccessBadge, formatAuthors, PaperLinkButtons, sourceLabel } from "@/components/paper-meta";
import { SubmitButton } from "@/components/submit-button";
import { cx, Textarea } from "@/components/ui";
import { savePaperAction, unsavePaperAction, updateNotesAction } from "@/lib/actions/papers";
import { LOADING_COPY } from "@/lib/copy/loading";
import { db } from "@/lib/db";
import { getCurrentUser, requireUser, visiblePaperWhere } from "@/lib/session";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ project?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
  const paper = user ? await db.paper.findFirst({ where: visiblePaperWhere(id, user.id), select: { title: true } }) : null;
  return { title: paper?.title ?? "Paper" };
}

export default async function PaperPage({ params, searchParams }: Props) {
  const [{ id }, { project: fromProjectId }] = await Promise.all([params, searchParams]);
  const user = await requireUser();

  const paper = await db.paper.findFirst({ where: visiblePaperWhere(id, user.id) });
  if (!paper) notFound();

  const projects = await db.project.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: { savedPapers: { where: { paperId: paper.id } } },
  });
  const backProject = projects.find((p) => p.id === fromProjectId);

  const facts = [
    ["Published in", paper.venue ?? "Not listed"],
    ["Year", paper.year ?? "Not listed"],
    ["DOI", paper.doi ?? "None registered"],
    ["Citations", paper.citedByCount?.toLocaleString() ?? "Unknown"],
    ["Retrieved from", paper.sources.map(sourceLabel).join(", ")],
  ];

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-12 px-4 pb-16 pt-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:px-10">
      <article className="min-w-0 max-w-3xl">
        {backProject && (
          <Link
            href={`/projects/${backProject.id}`}
            className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink"
          >
            <ArrowLeftIcon className="size-4" />
            {backProject.title}
          </Link>
        )}
        <h1 className="mt-4 text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{paper.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">{formatAuthors(paper.authors, 30)}</p>
        <div className="mt-4">
          <AccessBadge isOpenAccess={paper.isOpenAccess} oaPdfUrl={paper.oaPdfUrl} />
        </div>

        <dl className="mt-8 grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2.5 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-faint">{label}</dt>
              <dd className="min-w-0 break-words text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        <section className="mt-10">
          <h2 className="text-sm font-semibold text-ink">Abstract</h2>
          <p className="mt-3 whitespace-pre-line text-[0.9375rem] leading-7 text-ink/85">
            {paper.abstract ?? <span className="italic text-faint">The source did not provide an abstract.</span>}
          </p>
        </section>

        <section className="mt-10">
          <h2 className="text-sm font-semibold text-ink">Access</h2>
          <p className="mt-2 text-sm text-muted">
            {paper.isOpenAccess && paper.oaPdfUrl
              ? "A legitimate open-access PDF is available from the host below."
              : paper.isOpenAccess
                ? "This paper is open access. Read it at the source; no direct PDF link was found."
                : "Available via publisher or library. Use the publisher link, your institution, or your library to read the full text."}
          </p>
          <div className="mt-4">
            <PaperLinkButtons paper={{ ...paper, oaPdfUrl: paper.isOpenAccess ? paper.oaPdfUrl : null }} />
          </div>
        </section>
      </article>

      <aside className="min-w-0 lg:pt-10">
        <h2 className="text-sm font-semibold text-ink">Add to a project</h2>
        {projects.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            <Link href="/" className="font-semibold text-accent-ink hover:underline">Search a topic</Link> to start a project.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {projects.map((project) => {
              const saved = project.savedPapers[0];
              return (
                <li key={project.id} className={cx("rounded-xl px-3 py-2.5", saved ? "bg-accent-soft/60" : "bg-sunken/60")}>
                  <div className="flex items-center justify-between gap-3">
                    <Link href={`/projects/${project.id}`} className="min-w-0 truncate text-sm font-medium hover:text-accent">
                      {project.title}
                    </Link>
                    <form action={(saved ? unsavePaperAction : savePaperAction).bind(null, project.id, paper.id)}>
                      <button
                        type="submit"
                        aria-label={saved ? `Remove from ${project.title}` : `Add to ${project.title}`}
                        className={cx(
                          "grid size-7 place-items-center rounded-full transition-colors",
                          saved
                            ? "bg-accent text-on-accent hover:bg-accent-hover"
                            : "border border-line-strong bg-surface text-muted hover:border-accent hover:text-accent",
                        )}
                      >
                        <FormPending
                          label={saved ? LOADING_COPY.removingFromProject : LOADING_COPY.addingToProject}
                          className="text-xs"
                        >
                          {saved ? <CheckIcon className="size-3.5" strokeWidth={2.4} /> : <PlusIcon className="size-3.5" strokeWidth={2.2} />}
                        </FormPending>
                      </button>
                    </form>
                  </div>
                  {saved && (
                    <form action={updateNotesAction.bind(null, project.id, paper.id)} className="mt-2.5 space-y-2">
                      <Textarea
                        name="notes"
                        rows={3}
                        defaultValue={saved.notes ?? ""}
                        placeholder="Notes for this project"
                        aria-label={`Notes for ${project.title}`}
                        className="text-[0.8125rem]"
                      />
                      <SubmitButton variant="secondary" size="sm" pendingText="Saving…">Save notes</SubmitButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
