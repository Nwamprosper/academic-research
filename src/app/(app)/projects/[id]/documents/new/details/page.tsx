import { profileDocType } from "@/lib/schools/profile";
import { schoolOf } from "@/lib/templates/schools";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "@/components/icons";
import { ProjectDetailsForm } from "@/components/project-details-form";
import { emptyBrief, storedBrief } from "@/lib/brief/schema";
import { fullDocumentActionFor } from "@/lib/billing/full-document";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isHigherDegree } from "@/lib/work-types";

const D = FULL_DOCUMENT_COPY.details;

export const metadata: Metadata = { title: D.metaTitle };

export default async function ProjectDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const user = await requireUser();
  const project = await db.project.findFirst({
    where: { id: projectId, userId: user.id },
    select: {
      id: true,
      title: true,
      topic: true,
      projectType: true,
      schoolFormat: true,
      briefJson: true,
      briefConfirmedAt: true,
    },
  });
  if (!project || !fullDocumentActionFor(project.projectType)) notFound();
  const saved = storedBrief(project);
  const brief = saved ?? {
    ...emptyBrief(),
    title_or_topic: project.title || project.topic,
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-4 sm:px-6">
      <Link href={`/projects/${projectId}/documents/new`} className="inline-flex max-w-full items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink">
        <ArrowLeftIcon className="size-4" />
        <span>{D.back}</span>
      </Link>
      <header className="mt-4">
        <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{D.title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{D.lead}</p>
      </header>
      <div className="mt-6">
        <ProjectDetailsForm projectId={projectId} brief={brief} higherDegree={isHigherDegree(project.projectType ?? "")} showCourse={schoolOf(project.projectType, project.schoolFormat) !== null && profileDocType(project.projectType) === "seminar-paper"} />
      </div>
    </div>
  );
}
