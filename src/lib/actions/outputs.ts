"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { OUTPUT_MANAGE_COPY } from "@/lib/copy/outputs";
import { deleteOutput, renameOutput } from "@/lib/generation/manage";
import { requireUser } from "@/lib/session";

export type OutputManageResult = { ok: true } | { ok: false; message: string };

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const E = OUTPUT_MANAGE_COPY.errors;

export async function renameOutputAction(projectId: string, outputId: string, title: string): Promise<OutputManageResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(projectId).success || !idSchema.safeParse(outputId).success) return { ok: false, message: E.notFound };
  const result = await renameOutput(user.id, outputId, title);
  if (!result.ok) return { ok: false, message: result.reason === "invalid" ? E.titleInvalid : E.notFound };
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/outputs/${outputId}`);
  return { ok: true };
}

export async function deleteOutputAction(projectId: string, outputId: string): Promise<OutputManageResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(projectId).success || !idSchema.safeParse(outputId).success) return { ok: false, message: E.notFound };
  const result = await deleteOutput(user.id, outputId);
  if (!result.ok) return { ok: false, message: result.reason === "busy" ? E.busy : result.reason === "failed" ? E.failed : E.notFound };
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}
