"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { getCurrentUser } from "@/lib/session";
import { isFileRole, type FileRole } from "@/lib/templates/format-guide";
import { analyseFormatGuide } from "@/lib/templates/format-guide-ai";
import { blobConfigured } from "@/lib/uploads/blob";
import { deleteProjectFile, processProjectFile, retryProjectFile, setFileCite, setFileRole, setTextConfirmed } from "@/lib/uploads/service";

export type FileActionResult = { ok: true } | { ok: false; message: string };

const idSchema = z.string().min(1).max(64);

async function ownerId(): Promise<string | null> {
  const user = await getCurrentUser();
  return user?.id ?? null;
}

export async function retryFileAction(fileId: string): Promise<FileActionResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(fileId);
  if (!userId || !id.success) return { ok: false, message: UPLOADS_COPY.retryFailed };
  if (!blobConfigured()) return { ok: false, message: UPLOADS_COPY.errors.notSetUp };
  if (!(await retryProjectFile(userId, id.data))) return { ok: false, message: UPLOADS_COPY.retryFailed };
  after(() => processProjectFile(id.data));
  return { ok: true };
}

export async function confirmFileTextAction(fileId: string, confirmed: boolean): Promise<FileActionResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(fileId);
  if (!userId || !id.success || typeof confirmed !== "boolean") return { ok: false, message: UPLOADS_COPY.confirmFailed };
  if (!(await setTextConfirmed(userId, id.data, confirmed))) return { ok: false, message: UPLOADS_COPY.confirmFailed };
  return { ok: true };
}

/**
 * "Use as format guide" (role "format_guide") and back ("material"); also sets "chapter_upload". Marking
 * a guide replaces the project's previous one and reads its format in the background.
 */
export async function setFileRoleAction(fileId: string, role: FileRole): Promise<FileActionResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(fileId);
  if (!userId || !id.success || !isFileRole(role)) return { ok: false, message: UPLOADS_COPY.formatGuide.failed };
  const result = await setFileRole(userId, id.data, role);
  if (!result.ok) return result;
  if (result.analyse) after(() => analyseFormatGuide(id.data));
  return { ok: true };
}

/** Saves the citation details the student confirmed or edited for a file ("Add details" on the Files page). */
export async function saveFileCiteAction(fileId: string, details: { title: string; authors: string; year: string; source: string; doi: string }): Promise<FileActionResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(fileId);
  if (!userId || !id.success) return { ok: false, message: UPLOADS_COPY.cite.failed };
  if (!(await setFileCite(userId, id.data, details))) return { ok: false, message: UPLOADS_COPY.cite.failed };
  return { ok: true };
}

export async function deleteFileAction(fileId: string): Promise<FileActionResult> {
  const userId = await ownerId();
  const id = idSchema.safeParse(fileId);
  if (!userId || !id.success) return { ok: false, message: UPLOADS_COPY.removeFailed };
  if (!(await deleteProjectFile(userId, id.data))) return { ok: false, message: UPLOADS_COPY.removeFailed };
  revalidatePath("/account");
  return { ok: true };
}
