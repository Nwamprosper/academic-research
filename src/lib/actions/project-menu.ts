"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { deleteProjectWithFiles } from "@/lib/uploads/service";

export type ProjectMenuResult = { ok: boolean };

const idSchema = z.string().min(1).max(64);

async function ownerId() {
  const user = await getCurrentUser();
  return user?.id ?? null;
}

/** Sets `pinnedAt` or `hiddenAt` on a project the user owns, keeping `updatedAt` so recency is unchanged. */
async function setFlag(projectId: unknown, field: "pinnedAt" | "hiddenAt", on: unknown): Promise<ProjectMenuResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(projectId);
  if (!userId || !id.success || typeof on !== "boolean") return { ok: false };

  const project = await db.project.findFirst({ where: { id: id.data, userId }, select: { updatedAt: true } });
  if (!project) return { ok: false };
  const { count } = await db.project.updateMany({
    where: { id: id.data, userId },
    data: { [field]: on ? new Date() : null, updatedAt: project.updatedAt },
  });
  if (count === 0) return { ok: false };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setProjectPinnedAction(projectId: string, pinned: boolean) {
  return setFlag(projectId, "pinnedAt", pinned);
}

export async function setProjectHiddenAction(projectId: string, hidden: boolean) {
  return setFlag(projectId, "hiddenAt", hidden);
}

/** Stored files are deleted first; searches, papers, drafts and file rows go through the schema's cascades. */
export async function deleteProjectFromMenuAction(projectId: string): Promise<ProjectMenuResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(projectId);
  if (!userId || !id.success) return { ok: false };
  const count = await deleteProjectWithFiles(userId, id.data);
  if (count === 0) return { ok: false };
  revalidatePath("/", "layout");
  return { ok: true };
}
