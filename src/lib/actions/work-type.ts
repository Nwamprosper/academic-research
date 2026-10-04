"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { getPlanConfig } from "@/lib/billing/config";
import { lockedWorkTypes, workTypeUpgradeMessage } from "@/lib/billing/locks";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { isWorkType, resolveProjectType, type WorkType } from "@/lib/work-types";

export type WorkTypeResult = { ok: true; workType: WorkType } | { ok: false; message: string; upgrade?: boolean };

/**
 * Changes a research project's work type (the project-page select). Keeps a saved brief's `project_type`
 * in step, since `Project.projectType` is the single source. Guided projects keep their type.
 */
export async function setWorkTypeAction(projectId: string, workType: string): Promise<WorkTypeResult> {
  const user = await getCurrentUser();
  if (!user || typeof projectId !== "string" || !isWorkType(workType)) return { ok: false, message: WORK_TYPE_COPY.saveFailed };
  const project = await db.project.findFirst({
    where: { id: projectId, userId: user.id },
    select: { id: true, projectType: true, briefJson: true },
  });
  if (!project) return { ok: false, message: WORK_TYPE_COPY.saveFailed };

  const next = resolveProjectType(project.projectType, workType);
  if (next !== workType) return { ok: false, message: WORK_TYPE_COPY.saveFailed };
  if (lockedWorkTypes(await getPlanConfig(user.plan)).includes(next)) return { ok: false, message: workTypeUpgradeMessage(next), upgrade: true };
  const brief = project.briefJson && typeof project.briefJson === "object" && !Array.isArray(project.briefJson) ? project.briefJson : null;
  await db.project.updateMany({
    where: { id: project.id, userId: user.id },
    data: {
      projectType: next,
      ...(brief ? { briefJson: { ...(brief as Prisma.JsonObject), project_type: next } } : {}),
    },
  });
  revalidatePath(`/projects/${project.id}`);
  return { ok: true, workType: next };
}
