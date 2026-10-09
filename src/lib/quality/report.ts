import "server-only";
import { QUALITY_COPY } from "@/lib/copy/quality";
import { db } from "@/lib/db";
import { createTicket } from "@/lib/support/tickets";
import { effectiveTier } from "./tier";

export const ACCURACY_COMMENT_MAX = 2000;

/**
 * "Report an accuracy problem": a high-priority support ticket (category "accuracy", counted in the admin
 * attention list and the support desk) with a link to the output. The ticket count is the quality metric.
 */
export async function reportAccuracyProblem(
  user: { id: string; email: string | null },
  input: { comment: string; outputId?: string | null },
): Promise<boolean> {
  const comment = input.comment.trim().slice(0, ACCURACY_COMMENT_MAX);
  if (!comment) return false;
  const output = input.outputId
    ? await db.generation.findFirst({
        where: { id: input.outputId, userId: user.id },
        select: { id: true, task: true, projectId: true, project: { select: { projectType: true, qualityTier: true } } },
      })
    : null;
  const base = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
  const where = output ? `\n\nOutput: ${base}/projects/${output.projectId}/outputs/${output.id} (${output.task}, ${effectiveTier(output.project)} level)` : "";
  await createTicket({
    userId: user.id,
    contactEmail: user.email,
    category: "accuracy",
    subject: QUALITY_COPY.report.subject,
    body: `${comment}${where}`,
    priority: "high",
  });
  return true;
}
