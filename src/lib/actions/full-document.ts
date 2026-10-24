"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import {
  approveSegment,
  attachChapterUpload,
  cancelDocument,
  continueWithPlaceholder,
  nudgeDocument,
  removeChapterUpload,
  retryDocument,
  rewriteSegment,
  startFullDocument,
  unlockPreview,
  type ActionResult,
  type NeededInput,
} from "@/lib/full-document/runner";
import { MAX_SETUP_TEXT, setupInputSchema } from "@/lib/full-document/types";
import { getCurrentUser } from "@/lib/session";

const E = FULL_DOCUMENT_COPY.errors;
const idSchema = z.string().min(1).max(64);
const keySchema = z.string().regex(/^(prelims|ch\d{1,2}|abstract|consistency)$/);

export type StartDocumentResult = { ok: true; documentId: string } | { ok: false; message: string; upgrade?: boolean; documentId?: string; needs?: NeededInput[] };

/** Starts a full document from the setup screen. */
export async function startFullDocumentAction(projectId: string, input: unknown): Promise<StartDocumentResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: E.generic };
  const id = idSchema.safeParse(projectId);
  const setup = setupInputSchema.safeParse(input);
  if (!id.success || !setup.success) return { ok: false, message: E.invalid };
  try {
    const result = await startFullDocument(user.id, id.data, setup.data);
    if (!result.ok) return { ok: false, message: result.message, upgrade: result.reason === "NEED_UPGRADE", documentId: result.documentId, needs: result.needs };
    revalidatePath(`/projects/${id.data}`);
    return { ok: true, documentId: result.documentId };
  } catch (error) {
    console.error(JSON.stringify({ event: "full_document.start_failed", error: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) }));
    return { ok: false, message: E.generic };
  }
}

async function run(documentId: string, action: (userId: string, documentId: string) => Promise<ActionResult>): Promise<ActionResult> {
  const user = await getCurrentUser();
  const id = idSchema.safeParse(documentId);
  if (!user || !id.success) return { ok: false, message: E.notFound };
  try {
    return await action(user.id, id.data);
  } catch (error) {
    console.error(JSON.stringify({ event: "full_document.action_failed", error: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) }));
    return { ok: false, message: E.generic };
  }
}

export async function approveSegmentAction(documentId: string, key: string): Promise<ActionResult> {
  const k = keySchema.safeParse(key);
  if (!k.success) return { ok: false, message: E.notWaiting };
  return run(documentId, (userId, id) => approveSegment(userId, id, k.data));
}

export async function rewriteSegmentAction(documentId: string, key: string, instructions: string): Promise<ActionResult> {
  const k = keySchema.safeParse(key);
  const text = z.string().trim().min(1).max(MAX_SETUP_TEXT).safeParse(instructions);
  if (!k.success || !text.success) return { ok: false, message: E.invalid };
  return run(documentId, (userId, id) => rewriteSegment(userId, id, k.data, text.data));
}

export async function cancelDocumentAction(documentId: string): Promise<ActionResult> {
  return run(documentId, cancelDocument);
}

export async function retryDocumentAction(documentId: string): Promise<ActionResult> {
  return run(documentId, retryDocument);
}

/** Continues a Free-plan preview after an upgrade. `upgrade`: the plan still has previews (open the plans page). */
export async function unlockPreviewAction(documentId: string): Promise<ActionResult | { ok: false; message: string; upgrade: true }> {
  const user = await getCurrentUser();
  const id = idSchema.safeParse(documentId);
  if (!user || !id.success) return { ok: false, message: E.notFound };
  try {
    const result = await unlockPreview(user.id, id.data);
    if (!result.ok && result.reason === "NEED_UPGRADE") return { ok: false, message: result.message, upgrade: true };
    return result.ok ? { ok: true } : { ok: false, message: result.message };
  } catch (error) {
    console.error(JSON.stringify({ event: "full_document.unlock_failed", error: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) }));
    return { ok: false, message: E.generic };
  }
}

export async function attachChapterUploadAction(documentId: string, key: string, fileId: string): Promise<ActionResult> {
  const k = keySchema.safeParse(key);
  const f = idSchema.safeParse(fileId);
  if (!k.success || !f.success) return { ok: false, message: E.fileNotFound };
  return run(documentId, (userId, id) => attachChapterUpload(userId, id, k.data, f.data));
}

export async function removeChapterUploadAction(documentId: string, key: string): Promise<ActionResult> {
  const k = keySchema.safeParse(key);
  if (!k.success) return { ok: false, message: E.notWaiting };
  return run(documentId, (userId, id) => removeChapterUpload(userId, id, k.data));
}

/** Needs Input: carry on without the student's own chapter (written as a labelled placeholder). */
export async function continueWithPlaceholderAction(documentId: string, key: string): Promise<ActionResult> {
  const k = keySchema.safeParse(key);
  if (!k.success) return { ok: false, message: E.notWaiting };
  return run(documentId, (userId, id) => continueWithPlaceholder(userId, id, k.data));
}

/** "Retry this step" for a document that stopped moving. */
export async function nudgeDocumentAction(documentId: string): Promise<ActionResult> {
  return run(documentId, nudgeDocument);
}
