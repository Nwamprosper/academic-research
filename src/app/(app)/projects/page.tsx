import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { SidebarProjects } from "@/components/sidebar-projects";
import { PageHeader } from "@/components/ui/page-header";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Projects" };

/** The Projects tab: the same list the desktop sidebar shows, for phones and the icon rail. */
export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = await db.project.findMany({
    where: { userId: user.id },
    orderBy: [{ pinnedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
    take: 100,
    select: { id: true, title: true, pinnedAt: true, hiddenAt: true, updatedAt: true },
  });
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <PageHeader title="Projects" />
      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-5 py-8 text-center">
          <p className="font-semibold text-ink">No projects yet</p>
          <p className="mt-1 text-sm text-muted">Search a topic or choose what to write, and your project will appear here.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/research" className={buttonClass("primary", "lg")}>
              Find papers
            </Link>
            <Link href="/write" className={buttonClass("secondary", "lg")}>
              Write a document
            </Link>
          </div>
        </div>
      ) : (
        <SidebarProjects projects={projects} pathname="/projects" />
      )}
    </div>
  );
}
