"use server";

import { revalidatePath } from "next/cache";
import { BEST_PAPERS_COPY as C } from "@/lib/copy/best-papers";
import { isShortlistFocus, type PaperTier } from "@/lib/papers/best";
import { approveShortlist, cancelShortlist, proposeShortlist, setPaperTier, ShortlistError, type ShortlistProposal } from "@/lib/papers/shortlist";
import { requireUser } from "@/lib/session";

type Failure = { ok: false; message: string };

function failure(error: unknown, fallback: string): Failure {
  if (error instanceof ShortlistError) return { ok: false, message: error.message };
  console.error("Best papers failed:", error);
  return { ok: false, message: fallback };
}

/** Free: ranks the project's search results without any model call. */
export async function proposeShortlistAction(projectId: string, focus: string): Promise<({ ok: true } & ShortlistProposal) | Failure> {
  const user = await requireUser();
  try {
    return { ok: true, ...(await proposeShortlist(user.id, projectId, isShortlistFocus(focus) ? focus : "balanced")) };
  } catch (error) {
    return failure(error, C.failed);
  }
}

export async function approveShortlistAction(shortlistId: string, core: string[], reserve: string[]): Promise<{ ok: true; message: string } | Failure> {
  const user = await requireUser();
  try {
    const result = await approveShortlist(user.id, shortlistId, core, reserve);
    revalidatePath(`/projects/${result.projectId}`, "layout");
    return { ok: true, message: C.approved(result.core, result.reserve) };
  } catch (error) {
    return failure(error, C.approveFailed);
  }
}

export async function cancelShortlistAction(shortlistId: string): Promise<{ ok: true }> {
  const user = await requireUser();
  await cancelShortlist(user.id, shortlistId).catch((error) => console.error("Cancelling shortlist failed:", error));
  return { ok: true };
}

export async function setPaperTierAction(projectId: string, paperId: string, tier: PaperTier): Promise<{ ok: true } | Failure> {
  const user = await requireUser();
  try {
    await setPaperTier(user.id, projectId, paperId, tier === "reserve" ? "reserve" : "core");
    return { ok: true };
  } catch (error) {
    return failure(error, C.approveFailed);
  }
}
