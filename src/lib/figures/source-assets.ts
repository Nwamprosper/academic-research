import "server-only";
import { db } from "@/lib/db";
import { splitName } from "@/lib/ai/citations";
import { blobInfo, writeBlob } from "@/lib/uploads/blob";
import { citeComplete, displayTitle, type CiteMeta } from "@/lib/uploads/cite-meta";
import { tableMarkdown, type PdfAssets } from "@/lib/uploads/pdf-assets";
import { addStorage } from "@/lib/uploads/storage";
import { prepareFigure } from "./image";
import { MAX_FIGURES } from "./types";

/** Tables kept per project from uploaded PDFs. */
export const MAX_SOURCE_TABLES = 20;

/** "(Surname et al., 2020)" from verified details, otherwise the unpublished-document label; never invented. */
export function creditFor(cite: CiteMeta | null | undefined, fileName: string): string {
  if (!citeComplete(cite)) return `Unpublished document: ${displayTitle(fileName, cite)}`;
  const surnames = cite.authors.map((a) => splitName(a).surname);
  const who = surnames.length === 1 ? surnames[0] : surnames.length === 2 ? `${surnames[0]} & ${surnames[1]}` : `${surnames[0]} et al.`;
  return `(${who}, ${cite.year})`;
}

type SourceFile = { id: string; userId: string; projectId: string; originalName: string };

/**
 * Stores the images and tables found in a PDF as the project's figures and tables, each with its original
 * caption and a source credit. Existing limits apply: figures per project, and the user's storage left.
 * Replaces what an earlier run for the same file stored.
 */
export async function saveSourceAssets(file: SourceFile, cite: CiteMeta | null, assets: PdfAssets, storageLeft: number): Promise<{ figures: number; tables: number }> {
  const credit = creditFor(cite, file.originalName);
  await removeSourceAssets(file.id);
  let figures = 0;
  let order = await db.figure.count({ where: { projectId: file.projectId, userId: file.userId } });
  let left = storageLeft;
  const base = file.originalName.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 60) || "source";

  for (const image of assets.images) {
    if (order >= MAX_FIGURES) break;
    const prepared = await prepareFigure(image.png);
    if (prepared.data.byteLength > left) continue;
    const ext = prepared.mediaType === "image/png" ? "png" : "jpg";
    const name = `${base}-p${image.page}.${ext}`;
    const record = await db.projectFile.create({
      data: {
        userId: file.userId,
        projectId: file.projectId,
        kind: "image",
        originalName: name,
        mime: prepared.mediaType,
        bytes: prepared.data.byteLength,
        blobPath: `uploads/${file.userId}/${file.projectId}/${file.id}-p${image.page}-${figures + 1}-figure.${ext}`,
        status: "pending",
        role: "figure",
      },
      select: { id: true, blobPath: true },
    });
    await writeBlob(record.blobPath, prepared.data, prepared.mediaType);
    const info = await blobInfo(record.blobPath);
    await db.$transaction(async (tx) => {
      await tx.projectFile.update({ where: { id: record.id }, data: { status: "ready", blobUrl: info?.url ?? "", bytes: info?.size ?? prepared.data.byteLength } });
      await addStorage(tx, file.userId, info?.size ?? prepared.data.byteLength);
      await tx.figure.create({
        data: {
          userId: file.userId,
          projectId: file.projectId,
          fileId: record.id,
          // The caption is the document's own, so it counts as confirmed; the credit names the document.
          caption: image.caption.slice(0, 300),
          captionConfirmed: true,
          rightsConfirmed: true,
          credit,
          sourceFileId: file.id,
          sourcePage: image.page,
          width: prepared.width,
          height: prepared.height,
          warnings: prepared.warnings,
          order: order++,
        },
      });
    });
    left -= prepared.data.byteLength;
    figures++;
  }

  const existing = await db.sourceTable.count({ where: { projectId: file.projectId, userId: file.userId } });
  const tables = assets.tables.slice(0, Math.max(0, MAX_SOURCE_TABLES - existing));
  if (tables.length) {
    await db.sourceTable.createMany({
      data: tables.map((t) => ({ userId: file.userId, projectId: file.projectId, sourceFileId: file.id, page: t.page, caption: t.caption.slice(0, 400), rows: t.rows, credit })),
    });
  }
  return { figures, tables: tables.length };
}

/** Removes the figures and tables an earlier run stored for a file (and the figure images). */
export async function removeSourceAssets(sourceFileId: string): Promise<void> {
  const figures = await db.figure.findMany({ where: { sourceFileId }, select: { id: true, fileId: true, userId: true } });
  if (figures.length) {
    const { deleteProjectFile } = await import("@/lib/uploads/service");
    await db.figure.deleteMany({ where: { id: { in: figures.map((f) => f.id) } } });
    for (const f of figures) if (f.fileId) await deleteProjectFile(f.userId, f.fileId).catch(() => {});
  }
  await db.sourceTable.deleteMany({ where: { sourceFileId } });
}

/** When the student edits a document's citation details, the credit lines of its figures and tables follow. */
export async function refreshSourceCredits(file: { id: string; originalName: string }, cite: CiteMeta | null): Promise<void> {
  const credit = creditFor(cite, file.originalName);
  await Promise.all([db.figure.updateMany({ where: { sourceFileId: file.id }, data: { credit } }), db.sourceTable.updateMany({ where: { sourceFileId: file.id }, data: { credit } })]);
}

export type WritingTable = { id: string; caption: string };

/** Tables the writer may place. */
export async function sourceTablesForWriting(userId: string, projectId: string): Promise<WritingTable[]> {
  const rows = await db.sourceTable.findMany({ where: { userId, projectId }, orderBy: { createdAt: "asc" }, select: { id: true, caption: true } });
  return rows;
}

export const SRC_TABLE_TOKEN_RE = /^[ \t]*\[\[srctable:([A-Za-z0-9_-]{1,40})\]\][ \t]*$/gm;

/**
 * Replaces each `[[srctable:<id>]]` line with the table as Markdown: a `{{table:...}}` caption marker (numbered
 * "Table n" in order with the other tables), the table, and its "Source: (Author, Year)" line. The caption is the
 * original one. A table placed twice appears once, and an unknown id is removed.
 */
export async function expandSourceTables(markdown: string, userId: string, projectId: string): Promise<string> {
  if (!markdown.includes("[[srctable:")) return markdown;
  const ids = [...new Set([...markdown.matchAll(SRC_TABLE_TOKEN_RE)].map((m) => m[1]))];
  const rows = ids.length ? await db.sourceTable.findMany({ where: { id: { in: ids }, userId, projectId } }) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const used = new Set<string>();
  return markdown
    .replace(SRC_TABLE_TOKEN_RE, (_m, id: string) => {
      const row = byId.get(id);
      if (!row || used.has(id)) return "";
      used.add(id);
      const cells = Array.isArray(row.rows) ? (row.rows as unknown[]).filter((r): r is string[] => Array.isArray(r)) : [];
      if (cells.length < 2) return "";
      return `\n{{table:src${id}}} ${row.caption.replace(/[.]$/, "")}\n\n${tableMarkdown(cells)}\n\n${row.credit ? `Source: ${row.credit.replace(/[.]$/, "")}.` : ""}\n`;
    })
    .replace(/\n{3,}/g, "\n\n");
}
