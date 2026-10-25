"use server";

import { revalidatePath } from "next/cache";
import { FINISHED_STATUSES } from "@/lib/full-document/types";
import { db } from "@/lib/db";
import { isSchoolId } from "@/lib/templates/schools";
import { getCurrentUser } from "@/lib/session";
import { normaliseWorkType } from "@/lib/work-types";

export type SchoolFormatResult =
  | { ok: true; schoolFormat: string | null; rebuild: boolean }
  | { ok: false; message: string; needsConfirm?: boolean };

const FAILED = "The paper format could not be changed. Please try again.";

/**
 * Saves a Seminar Paper's school format (null = default). Changing it once a full document exists needs the
 * caller's confirmation and a rebuild (the existing document keeps the structure it was written with); a
 * document still being written blocks the change.
 */
export async function setSchoolFormatAction(projectId: string, schoolFormat: string | null, confirmed = false): Promise<SchoolFormatResult> {
  const user = await getCurrentUser();
  if (!user || typeof projectId !== "string" || (schoolFormat !== null && !isSchoolId(schoolFormat))) return { ok: false, message: FAILED };
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id }, select: { id: true, projectType: true, schoolFormat: true } });
  if (!project || normaliseWorkType(project.projectType) !== "seminar-paper") return { ok: false, message: FAILED };
  if ((project.schoolFormat ?? null) === schoolFormat) return { ok: true, schoolFormat, rebuild: false };

  const documents = await db.fullDocument.findMany({ where: { projectId: project.id, userId: user.id }, select: { status: true } });
  if (documents.some((d) => !FINISHED_STATUSES.has(d.status) && d.status !== "preview")) {
    return { ok: false, message: "A paper is being written. Change the format after it finishes." };
  }
  const rebuild = documents.some((d) => d.status === "complete" || d.status === "preview");
  if (rebuild && !confirmed) return { ok: false, message: "Confirm to change the format.", needsConfirm: true };

  await db.project.updateMany({ where: { id: project.id, userId: user.id }, data: { schoolFormat } });
  revalidatePath(`/projects/${project.id}`);
  return { ok: true, schoolFormat, rebuild };
}
