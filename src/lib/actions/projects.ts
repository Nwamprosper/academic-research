"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { deleteProjectWithFiles } from "@/lib/uploads/service";

const titleSchema = z.string().trim().min(1).max(200);

export async function renameProjectAction(projectId: string, formData: FormData) {
  const user = await requireUser();
  const parsed = titleSchema.safeParse(formData.get("title"));
  if (!parsed.success) return;
  await db.project.updateMany({ where: { id: projectId, userId: user.id }, data: { title: parsed.data } });
  revalidatePath("/", "layout");
}

export async function deleteProjectAction(projectId: string) {
  const user = await requireUser();
  await deleteProjectWithFiles(user.id, projectId);
  revalidatePath("/", "layout");
  redirect("/");
}
