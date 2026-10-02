"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser, visiblePaperWhere } from "@/lib/session";

async function ownedProject(projectId: string) {
  const user = await requireUser();
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id } });
  if (!project) throw new Error("Project not found");
  return { user, project };
}

async function addPaper(projectId: string, paperId: string) {
  const user = await requireUser();
  const [project, paper] = await Promise.all([
    db.project.findFirst({ where: { id: projectId, userId: user.id }, select: { id: true } }),
    db.paper.findFirst({ where: visiblePaperWhere(paperId, user.id), select: { id: true } }),
  ]);
  if (!project) throw new Error("Project not found");
  if (!paper) throw new Error("Paper not found");

  await db.savedPaper.upsert({
    where: { projectId_paperId: { projectId, paperId } },
    create: { projectId, paperId },
    update: {},
  });
}

async function removePaper(projectId: string, paperId: string) {
  await ownedProject(projectId);
  await db.savedPaper.deleteMany({ where: { projectId, paperId } });
}

/**
 * Called from the results list with optimistic UI, so it returns a result instead of revalidating:
 * the client already shows the new state.
 */
export async function setPaperPickedAction(projectId: string, paperId: string, picked: boolean) {
  try {
    await (picked ? addPaper(projectId, paperId) : removePaper(projectId, paperId));
    return { ok: true };
  } catch (error) {
    console.error("Updating pick failed:", error);
    return { ok: false };
  }
}

function refresh(projectId: string, paperId: string) {
  revalidatePath(`/projects/${projectId}`, "layout");
  revalidatePath(`/papers/${paperId}`);
}

export async function savePaperAction(projectId: string, paperId: string) {
  await addPaper(projectId, paperId);
  refresh(projectId, paperId);
}

export async function unsavePaperAction(projectId: string, paperId: string) {
  await removePaper(projectId, paperId);
  refresh(projectId, paperId);
}

export async function updateNotesAction(projectId: string, paperId: string, formData: FormData) {
  await ownedProject(projectId);
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 5000) || null;
  await db.savedPaper.updateMany({ where: { projectId, paperId }, data: { notes } });
  refresh(projectId, paperId);
}
