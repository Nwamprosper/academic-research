import type { Metadata } from "next";
import { ProjectView } from "@/components/project-view";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
  const project = user
    ? await db.project.findFirst({ where: { id, userId: user.id }, select: { title: true } })
    : null;
  return { title: project ? `${project.title} (earlier search)` : "Project" };
}

export default async function SearchResultsPage({ params }: { params: Promise<{ id: string; searchId: string }> }) {
  const { id, searchId } = await params;
  return <ProjectView projectId={id} searchId={searchId} />;
}
