"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { VERSIONS_COPY } from "@/lib/copy/versions";
import { getCurrentUser } from "@/lib/session";
import { restoreVersion, type RestoreResult } from "@/lib/versions/history";

const idSchema = z.string().min(1).max(64);

/** Restores a kept version of an output (Pro). */
export async function restoreVersionAction(projectId: string, outputId: string, versionId: string): Promise<RestoreResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: VERSIONS_COPY.notFound };
  if (![projectId, outputId, versionId].every((v) => idSchema.safeParse(v).success)) return { ok: false, message: VERSIONS_COPY.notFound };
  const result = await restoreVersion(user.id, outputId, versionId);
  if (result.ok) revalidatePath(`/projects/${projectId}`, "layout");
  return result;
}
