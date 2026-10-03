import "server-only";
import { Prisma, type Paper } from "@/generated/prisma/client";
import { embedTexts, toVectorLiteral } from "@/lib/ai/embeddings";
import { resolveRoute } from "@/lib/ai/models";
import { db } from "@/lib/db";
import { fullTextEligibility, ingestPaper, type IngestResult } from "@/lib/rag/ingest";
import { toPaperMeta } from "@/lib/rag/paper";
import type { VectorSearchFn } from "@/lib/rag/retrieve";
import type { DocumentSource } from "@/lib/rag/types";

/** The project's selected papers in pick order (P1 = first picked), only if the user owns the project. */
export async function loadSelectedPapers(userId: string, projectId: string, onlyIds?: string[]) {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    select: {
      id: true,
      topic: true,
      title: true,
      savedPapers: {
        where: onlyIds ? { paperId: { in: onlyIds } } : undefined,
        orderBy: { createdAt: "asc" },
        select: { paper: true },
      },
    },
  });
  if (!project) return null;
  return { project, papers: project.savedPapers.map((s) => s.paper) };
}

const RETRY_REASONS = new Set(["not_open_access", "no_pdf_url", "blocked_url"]);
const TRANSIENT_REASONS = new Set(["timeout", "network_error", "http_error"]);
const DAY_MS = 24 * 60 * 60 * 1000;

type DocumentState = {
  status: string;
  source: string;
  fallbackReason: string | null;
  embeddingModel: string | null;
  updatedAt: Date;
};

/** Whether a stored ingestion is missing, stale for the embedding model, or could now use an OA PDF. */
export function needsIngest(paper: Pick<Paper, "isOpenAccess" | "oaPdfUrl">, doc: DocumentState | null, model: string, now = Date.now()) {
  if (!doc) return true;
  if (doc.status === "pending" || doc.status === "failed") return true;
  if (doc.embeddingModel !== model) return true;
  if (doc.source === "abstract" && fullTextEligibility(paper) === null) {
    if (doc.fallbackReason && RETRY_REASONS.has(doc.fallbackReason)) return true;
    if (doc.fallbackReason && TRANSIENT_REASONS.has(doc.fallbackReason) && now - doc.updatedAt.getTime() > DAY_MS) return true;
  }
  return false;
}

export type UsageRecord = {
  task: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

const VECTOR_BATCH = 50;

async function storeIngestion(result: IngestResult, vectors: number[][], embeddingModel: string) {
  await db.$transaction(
    async (tx) => {
      const doc = await tx.document.upsert({
        where: { paperId: result.paperId },
        create: {
          paperId: result.paperId,
          source: result.source,
          status: result.status,
          fallbackReason: result.fallbackReason,
          pageCount: result.pageCount,
          referencesRemoved: result.referencesRemoved,
          embeddingModel,
          extractedAt: result.extractedAt,
        },
        update: {
          source: result.source,
          status: result.status,
          fallbackReason: result.fallbackReason,
          pageCount: result.pageCount,
          referencesRemoved: result.referencesRemoved,
          embeddingModel,
          extractedAt: result.extractedAt,
          error: null,
        },
        select: { id: true },
      });
      await tx.chunk.deleteMany({ where: { documentId: doc.id } });
      if (!result.chunks.length) return;

      const created = await tx.chunk.createManyAndReturn({
        data: result.chunks.map((c) => ({
          documentId: doc.id,
          index: c.index,
          page: c.page,
          pageEnd: c.pageEnd,
          section: c.section,
          text: c.text,
          tokenCount: c.tokenCount,
        })),
        select: { id: true, index: true },
      });
      const vectorByIndex = new Map(result.chunks.map((c, i) => [c.index, vectors[i]]));
      for (let i = 0; i < created.length; i += VECTOR_BATCH) {
        const batch = created.slice(i, i + VECTOR_BATCH);
        const ids = batch.map((c) => c.id);
        const literals = batch.map((c) => toVectorLiteral(vectorByIndex.get(c.index)!));
        await tx.$executeRaw`
          UPDATE "Chunk" AS c SET "embedding" = v.e::vector
          FROM unnest(${ids}::text[], ${literals}::text[]) AS v(id, e)
          WHERE c."id" = v.id`;
      }
    },
    { timeout: 60_000, maxWait: 15_000 },
  );
}

/**
 * Ingests (on demand) every paper that has no usable Document yet: OA PDF text when legitimately
 * available, otherwise the abstract. Chunks are embedded before anything is written, so a failed
 * embedding leaves no half-ingested rows.
 */
export async function ensureIngested(
  papers: Paper[],
  hooks: { onPaper?: (done: number, total: number) => void; usage: UsageRecord[] },
) {
  const { model } = resolveRoute("embed");
  const docs = await db.document.findMany({
    where: { paperId: { in: papers.map((p) => p.id) } },
    select: { paperId: true, status: true, source: true, fallbackReason: true, embeddingModel: true, updatedAt: true },
  });
  const byPaper = new Map(docs.map((d) => [d.paperId, d]));
  const todo = papers.filter((p) => needsIngest(p, byPaper.get(p.id) ?? null, model));

  let done = 0;
  hooks.onPaper?.(done, todo.length);
  for (const paper of todo) {
    const result = await ingestPaper(toPaperMeta(paper));
    const embedded = await embedTexts(result.chunks.map((c) => c.text));
    if (embedded.totalTokens) {
      hooks.usage.push({
        task: "embed",
        provider: "openai",
        model: embedded.model,
        inputTokens: embedded.totalTokens,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      });
    }
    await storeIngestion(result, embedded.vectors, embedded.model);
    hooks.onPaper?.(++done, todo.length);
  }
}

/** Ingestion source per paper ("pdf" | "abstract"), for labelling cached summaries. */
export async function documentSources(paperIds: string[]): Promise<Map<string, DocumentSource>> {
  const docs = await db.document.findMany({
    where: { paperId: { in: paperIds } },
    select: { paperId: true, source: true },
  });
  return new Map(docs.map((d) => [d.paperId, d.source as DocumentSource]));
}

type ChunkRow = {
  chunkId: string;
  paperId: string;
  source: DocumentSource;
  index: number;
  page: number | null;
  pageEnd: number | null;
  section: string | null;
  text: string;
  tokenCount: number;
  score: number;
};

/** Cosine similarity search restricted to the given (already ownership-checked) papers. */
export const searchChunks: VectorSearchFn = async ({ embedding, paperIds, limit }) => {
  if (!paperIds.length) return [];
  const vector = toVectorLiteral(embedding);
  const rows = await db.$queryRaw<ChunkRow[]>(Prisma.sql`
    SELECT c."id" AS "chunkId", d."paperId", d."source", c."index", c."page", c."pageEnd",
           c."section", c."text", c."tokenCount",
           1 - (c."embedding" <=> ${vector}::vector) AS "score"
    FROM "Chunk" c
    JOIN "Document" d ON d."id" = c."documentId"
    WHERE d."paperId" = ANY(${paperIds}::text[])
      AND d."status" IN ('ready', 'abstract_only')
      AND c."embedding" IS NOT NULL
    ORDER BY c."embedding" <=> ${vector}::vector
    LIMIT ${limit}
  `);
  return rows.map((r) => ({ ...r, index: Number(r.index), score: Number(r.score) }));
};
