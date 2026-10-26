import type { Brief } from "@/lib/brief/schema";
import { citationStyleOf } from "@/lib/export/references";
import { planSegments } from "@/lib/full-document/plan";
import { IT_REPORT_CHAPTERS } from "@/lib/it-report/chapters";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { isGuidedWorkType, type WorkType } from "@/lib/work-types";

/**
 * Chapter titles for the project hub timeline, read from the project's template (cached readings only).
 * This is the one place the hub learns the chapter list, so a per-institution structure template plugs in here.
 */
export async function hubChapters(
  project: { id: string; projectType: string | null; formatCache: unknown; citationStyle: string | null; schoolFormat?: string | null },
  brief: Brief | null,
  workType: WorkType,
): Promise<string[]> {
  if (workType === "it-report") return IT_REPORT_CHAPTERS.filter((c) => c.number != null).map((c) => c.title);
  if (isGuidedWorkType(workType)) return [];
  const { layout } = await resolveProjectLayout({
    kind: "full-document",
    project,
    documentFormat: brief?.document_format,
    country: brief?.country,
    citationStyle: citationStyleOf(project.citationStyle),
    read: false,
  });
  return planSegments(layout.template, { workType: project.projectType ?? "", studyType: "quantitative" })
    .filter((s) => s.role === "chapter")
    .map((s) => s.title);
}
