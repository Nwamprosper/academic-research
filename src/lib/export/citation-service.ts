import "server-only";
import { canExport, chargeAction } from "@/lib/billing/gate";
import { EXPORT_COPY } from "@/lib/copy/export";
import { db } from "@/lib/db";
import { FULL_DOCUMENT_TASK, HIDDEN_TASKS, type StoredReference } from "@/lib/generation/types";
import { citationFile, citationFileName, citationRecord, type CitationRecord } from "./citations";
import { EXPORT_MIME, isCitationFormat } from "./formats";
import { ExportError } from "./service";

const E = EXPORT_COPY.errors;
const PAPER_SELECT = { id: true, authors: true, year: true, title: true, venue: true, doi: true, landingUrl: true } as const;

export type CitationExport = { body: string; filename: string; contentType: string; count: number };

/**
 * BibTeX or RIS of an output's cited sources (with `outputId`) or of the project's picked papers (Pro).
 * Uploaded files have no bibliographic record and are left out. Checks: format, ownership, plan.
 */
export async function createCitationExport(userId: string, input: { projectId: string; format: unknown; outputId?: string | null }): Promise<CitationExport> {
  if (!isCitationFormat(input.format)) throw new ExportError(E.badCitationFormat, 400);
  const format = input.format;
  const project = await db.project.findFirst({ where: { id: input.projectId, userId }, select: { id: true, title: true, topic: true } });
  if (!project) throw new ExportError(E.notFound, 404);

  const gate = await canExport(userId, "export-citations");
  if (!gate.ok) throw new ExportError(gate.message, 402, gate.reason);

  let records: CitationRecord[];
  if (input.outputId) {
    const output = await db.generation.findFirst({
      where: { id: input.outputId, projectId: project.id, userId, OR: [{ task: { notIn: HIDDEN_TASKS } }, { task: FULL_DOCUMENT_TASK }] },
      select: { references: true },
    });
    if (!output) throw new ExportError(E.notFound, 404);
    const entries = ((output.references as { entries?: StoredReference[] } | null)?.entries ?? []).filter((r) => r.cited && r.basis !== "upload");
    const papers = entries.length ? await db.paper.findMany({ where: { id: { in: entries.map((r) => r.paperId) } }, select: PAPER_SELECT }) : [];
    const byId = new Map(papers.map((p) => [p.id, p]));
    records = entries.flatMap((r) => (byId.has(r.paperId) ? [citationRecord(byId.get(r.paperId)!)] : []));
  } else {
    const saved = await db.savedPaper.findMany({ where: { projectId: project.id }, orderBy: { createdAt: "asc" }, select: { paper: { select: PAPER_SELECT } } });
    records = saved.map((s) => citationRecord(s.paper));
  }
  if (!records.length) throw new ExportError(E.noCitations, 404);

  try {
    await chargeAction(userId, "export-citations", { note: `citations:${project.id}` });
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.charge_failed", action: "export-citations", error: error instanceof Error ? error.name : "UnknownError" }));
  }
  return {
    body: citationFile(records, format),
    filename: citationFileName(project.title || project.topic, format),
    contentType: EXPORT_MIME[format],
    count: records.length,
  };
}
