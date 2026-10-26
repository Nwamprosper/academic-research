import "server-only";
import { forEachLimit } from "@/lib/concurrency";
import { db } from "@/lib/db";
import { embedIfEnabled, ensureEmbedded, INGEST_CONCURRENCY, writeChunks, type UsageRecord } from "@/lib/generation/store";
import { readBlob } from "./blob";
import { buildSourceRecord, contentFingerprint, extractDoi, missingFields } from "@/lib/rag/source-record";
import { chunkDerived } from "./derived";

const MAX_DERIVED_BYTES = 16 * 1024 * 1024;

/** Extracted text of a file: inline copy when stored, otherwise the derived blob. */
export async function loadDerivedText(file: { derivedText: string | null; derivedTextPath: string | null }): Promise<string | null> {
  if (file.derivedText != null) return file.derivedText;
  if (!file.derivedTextPath) return null;
  const bytes = await readBlob(file.derivedTextPath, MAX_DERIVED_BYTES);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

/**
 * Chunks a ready file's text into the shared index (`Document.projectFileId`), replacing any earlier
 * chunks. Searchable by full text at once; when embeddings are configured the chunks are embedded before
 * anything is written, so a failure leaves no partial rows.
 */
export async function indexProjectFile(fileId: string, usage: UsageRecord[] = []): Promise<boolean> {
  const file = await db.projectFile.findUnique({
    where: { id: fileId },
    select: { id: true, projectId: true, status: true, pages: true, derivedText: true, derivedTextPath: true },
  });
  if (!file || file.status !== "ready") return false;
  const text = await loadDerivedText(file);
  if (!text?.trim()) return false;

  // One paper under two file names is one source: the later copy keeps no chunks of its own. The record read
  // from the first page holds only what the text states (a DOI); the rest stays empty for the student to fill.
  const contentHash = contentFingerprint(text);
  const earlier = await db.document.findFirst({
    where: { contentHash, duplicateOfId: null, projectFileId: { not: file.id }, projectFile: { projectId: file.projectId } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  const record = buildSourceRecord({ doi: extractDoi(text.slice(0, 4000)), fullText: true });
  const sourceMeta = { ...record, missingFields: missingFields(record) };
  const chunks = earlier ? [] : chunkDerived(text);
  const embedded = chunks.length
    ? await embedIfEnabled(
        chunks.map((c) => c.text),
        usage,
      )
    : null;
  const embeddingModel = embedded?.model ?? null;
  await db.$transaction(
    async (tx) => {
      const doc = await tx.document.upsert({
        where: { projectFileId: file.id },
        create: {
          projectFileId: file.id,
          source: "upload",
          status: "ready",
          pageCount: file.pages,
          contentHash,
          duplicateOfId: earlier?.id ?? null,
          sourceMeta,
          embeddingModel,
          extractedAt: new Date(),
        },
        update: {
          status: "ready",
          pageCount: file.pages,
          contentHash,
          duplicateOfId: earlier?.id ?? null,
          sourceMeta,
          embeddingModel,
          extractedAt: new Date(),
          error: null,
        },
        select: { id: true },
      });
      await writeChunks(tx, doc.id, chunks, embedded?.vectors ?? null);
    },
    { timeout: 60_000, maxWait: 15_000 },
  );
  return true;
}

/**
 * Indexes the given ready files that have no ready Document yet (e.g. indexing failed after processing),
 * then adds embeddings to indexed files that lack them when an embedding key is configured.
 */
export async function ensureFilesIndexed(fileIds: string[], usage: UsageRecord[]): Promise<void> {
  if (!fileIds.length) return;
  const docs = await db.document.findMany({
    where: { projectFileId: { in: fileIds } },
    select: { projectFileId: true, status: true },
  });
  const current = new Set(docs.filter((d) => d.status === "ready").map((d) => d.projectFileId));
  await forEachLimit(
    fileIds.filter((id) => !current.has(id)),
    INGEST_CONCURRENCY,
    async (id) => {
      try {
        await indexProjectFile(id, usage);
      } catch (error) {
        console.error(JSON.stringify({ event: "upload.index_failed", fileId: id, error: error instanceof Error ? error.name : "UnknownError" }));
      }
    },
  );
  await ensureEmbedded({ fileIds }, usage);
}
