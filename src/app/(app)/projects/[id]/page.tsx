import type { Metadata } from "next";
import { ProjectView } from "@/components/project-view";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
  const project = user
    ? await db.project.findFirst({ where: { id, userId: user.id }, select: { title: true } })
    : null;
  return { title: project?.title ?? "Project" };
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectView projectId={id} />;
}
