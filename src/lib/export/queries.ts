import "server-only";
import type { CitationStyleId, ReferencePaper } from "@/lib/ai/citations";
import { storedBrief } from "@/lib/brief/schema";
import { db } from "@/lib/db";
import { FULL_DOCUMENT_TASK, outputKindOf, type StoredReference } from "@/lib/generation/types";
import type { LayoutKind } from "@/lib/templates/layout";
import { sanitiseName } from "@/lib/uploads/kinds";
import { buildCover } from "./cover";
import { documentFormatOf, EXPORT_MIME, type DocumentFormat } from "./formats";
import { isCitationStyle } from "./references";

/** Paper metadata for the papers among stored references (uploaded files are skipped). */
export async function loadReferencePapers(stored: StoredReference[]): Promise<Map<string, ReferencePaper>> {
  const ids = stored.filter((r) => r.basis !== "upload").map((r) => r.paperId);
  if (!ids.length) return new Map();
  const papers = await db.paper.findMany({
    where: { id: { in: ids } },
    select: { id: true, authors: true, year: true, title: true, venue: true, doi: true, landingUrl: true, publisher: true, volume: true, issue: true, pages: true, sourceType: true, corporateAuthor: true },
  });
  return new Map(papers.map((p) => [p.id, { ...p, authors: Array.isArray(p.authors) ? (p.authors as { name: string }[]) : [] }]));
}

/** Download name from the title and document type, ASCII only (e.g. "Microfinance-in-Lagos-Literature-review.pdf"). */
export function exportFileName(title: string, documentType: string, extension: string = "pdf"): string {
  const clean = (s: string) => s.replace(/^\[|\]$/g, "").replace(/[\\/]/g, " ");
  return sanitiseName(`${clean(title)} ${documentType}.${extension}`.replace(/\s+/g, "-"));
}

export type ProjectInfo = { topic: string; title: string; briefJson: unknown; briefConfirmedAt: Date | null };

export function coverFor(project: ProjectInfo, kind: LayoutKind, question: string | null, now: Date) {
  const brief = storedBrief(project);
  return { brief, cover: buildCover({ brief, project, kind, question, now }) };
}

/** A stored, unexpired export of the user, with its download name; null otherwise. */
export async function findDownloadableExport(userId: string, exportId: string, now = new Date()) {
  const row = await db.export.findFirst({
    where: { id: exportId, userId, status: "ready", NOT: { blobPath: null }, expiresAt: { gt: now } },
    select: {
      blobPath: true,
      bytes: true,
      format: true,
      createdAt: true,
      generation: { select: { task: true, question: true } },
      project: { select: { topic: true, title: true, briefJson: true, briefConfirmedAt: true } },
    },
  });
  if (!row?.blobPath) return null;
  const kind: LayoutKind = row.generation.task === FULL_DOCUMENT_TASK ? "full-document" : outputKindOf(row.generation.task);
  const { cover } = coverFor(row.project, kind, row.generation.question, row.createdAt);
  const format = documentFormatOf(row.format);
  return { blobPath: row.blobPath, bytes: row.bytes, format, contentType: EXPORT_MIME[format], filename: exportFileName(cover.title, cover.documentType, format) };
}

export type ExportListItem = { id: string; format: DocumentFormat; citationStyle: CitationStyleId; bytes: number; createdAt: Date; expiresAt: Date };

/** Stored, unexpired exports of one output, newest first (for the output page). */
export async function listExports(userId: string, generationId: string, now = new Date()): Promise<ExportListItem[]> {
  const rows = await db.export.findMany({
    where: { userId, generationId, status: "ready", NOT: { blobPath: null }, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, format: true, citationStyle: true, bytes: true, createdAt: true, expiresAt: true },
  });
  return rows.map((r) => ({ ...r, format: documentFormatOf(r.format), citationStyle: isCitationStyle(r.citationStyle) ? r.citationStyle : "apa" }));
}
