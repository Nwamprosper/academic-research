"use server";

import { revalidatePath } from "next/cache";
import type { CitationStyleId } from "@/lib/ai/citations";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { isCitationStyle } from "@/lib/export/references";
import { getCurrentUser } from "@/lib/session";

export type CitationStyleResult = { ok: true; style: CitationStyleId } | { ok: false; message: string };

/**
 * Sets the project's reference style (APA or Harvard), used for in-text citations, the reference list,
 * copied text and exports. A confirmed brief is kept in step so Project details show the same choice.
 */
export async function setCitationStyleAction(projectId: string, style: unknown): Promise<CitationStyleResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: OUTPUT_COPY.errors.unauthorised };
  if (!isCitationStyle(style)) return { ok: false, message: OUTPUT_COPY.styleFailed };
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id }, select: { id: true, briefJson: true } });
  if (!project) return { ok: false, message: OUTPUT_COPY.errors.projectNotFound };

  const brief = project.briefJson && typeof project.briefJson === "object" && !Array.isArray(project.briefJson) ? project.briefJson : null;
  await db.project.updateMany({
    where: { id: project.id, userId: user.id },
    data: { citationStyle: style, ...(brief ? { briefJson: { ...brief, citation_style: style } } : {}) },
  });
  revalidatePath(`/projects/${project.id}`, "layout");
  return { ok: true, style };
}
