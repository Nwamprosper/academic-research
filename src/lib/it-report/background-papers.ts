import "server-only";
import type { Paper } from "@/generated/prisma/client";
import { EMPTY_FILTERS } from "@/lib/academic/filters";
import { searchAcademicSources, upsertPapers } from "@/lib/academic/search";
import type { Brief } from "@/lib/brief/schema";
import { db } from "@/lib/db";
import { AUTO_PAPER_COUNT, itReportPaperQuery } from "./paper-query";

/**
 * Finds a few published papers with abstracts for an IT report written without selected papers and
 * saves them as the project's picks, so they appear in the references and can be reviewed later.
 * They only support background statements. Any failure is logged and the report is written without them.
 */
export async function autoPickBackgroundPapers(input: { projectId: string; generationId: string; brief: Brief | null }): Promise<Paper[]> {
  const query = itReportPaperQuery(input.brief);
  if (!query) return [];
  try {
    const { drafts } = await searchAcademicSources({ query, filters: { ...EMPTY_FILTERS }, perPage: 15 });
    const chosen = drafts.filter((d) => d.abstract && d.abstract.trim().length >= 200).slice(0, AUTO_PAPER_COUNT);
    if (!chosen.length) return [];
    const ids = await upsertPapers(chosen);
    await db.savedPaper.createMany({
      data: ids.map((paperId) => ({ projectId: input.projectId, paperId })),
      skipDuplicates: true,
    });
    await db.generation.update({ where: { id: input.generationId }, data: { inputPaperIds: ids } });
    const papers = await db.paper.findMany({ where: { id: { in: ids } } });
    const order = new Map(ids.map((id, i) => [id, i]));
    return papers.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  } catch (error) {
    console.error(JSON.stringify({ event: "it_report.auto_papers_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return [];
  }
}
