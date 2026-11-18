import "server-only";
import { Prisma, type Paper } from "@/generated/prisma/client";
import { embedQuery, embedTexts, toVectorLiteral } from "@/lib/ai/embeddings";
import { embeddingsEnabled, resolveRoute } from "@/lib/ai/models";
import { forEachLimit } from "@/lib/concurrency";
import { db } from "@/lib/db";
import { cleanText } from "@/lib/rag/clean-text";
import { fullTextEligibility, ingestPaper, type IngestResult } from "@/lib/rag/ingest";
import { toPaperMeta } from "@/lib/rag/paper";
import { chunkTextHash, collapseDuplicatePapers } from "@/lib/rag/source-record";
import type { LeadChunksFn, LexicalSearchFn, RetrievalBackend, VectorSearchFn } from "@/lib/rag/retrieve";
import { fileIdOfKey, fileSourceKey, type ChunkDraft, type ContextChunk, type DocumentSource } from "@/lib/rag/types";

/**
 * The project's Core papers in pick order (P1 = first picked), only if the user owns the project. Reserve
 * papers and retracted papers are left out of new writing; `onlyIds` (an output's frozen sources) loads exactly those papers.
 */
export async function loadSelectedPapers(userId: string, projectId: string, onlyIds?: string[]) {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    select: {
      id: true,
      topic: true,
      title: true,
      projectType: true,
      qualityTier: true,
      briefJson: true,
      briefConfirmedAt: true,
      savedPapers: {
        where: onlyIds ? { paperId: { in: onlyIds } } : { tier: "core" },
        orderBy: { createdAt: "asc" },
        select: { paper: true },
      },
    },
  });
  if (!project) return null;
  const all = project.savedPapers.map((s) => s.paper);
  // Retracted work is never written from; callers report the dropped ones.
  return { project, papers: all.filter((p) => !p.isRetracted), retracted: all.filter((p) => p.isRetracted) };
}

const RETRY_REASONS = new Set(["not_open_access", "no_pdf_url", "blocked_url"]);
const TRANSIENT_REASONS = new Set(["timeout", "network_error", "http_error"]);
const DAY_MS = 24 * 60 * 60 * 1000;
const SEARCHABLE_STATUSES = ["ready", "abstract_only"];

type DocumentState = {
  status: string;
  source: string;
  fallbackReason: string | null;
  updatedAt: Date;
};

/**
 * Whether a stored ingestion is missing, failed, or could now use an OA PDF. Missing or stale embeddings
 * never trigger a re-ingest: `ensureEmbedded` adds them to the stored chunks.
 */
export function needsIngest(paper: Pick<Paper, "isOpenAccess" | "oaPdfUrl">, doc: DocumentState | null, now = Date.now()) {
  if (!doc) return true;
  if (doc.status === "pending" || doc.status === "failed") return true;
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
/** Papers (or uploaded files) downloaded, parsed and embedded at the same time. */
export const INGEST_CONCURRENCY = 4;

/** Vectors for `texts` when embeddings are configured (usage recorded); null when they are not. */
export async function embedIfEnabled(texts: string[], usage: UsageRecord[]): Promise<{ model: string; vectors: number[][] } | null> {
  if (!embeddingsEnabled()) return null;
  const embedded = await embedTexts(texts);
  if (embedded.totalTokens) {
    usage.push({
      task: "embed",
      provider: "openai",
      model: embedded.model,
      inputTokens: embedded.totalTokens,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
  }
  return { model: embedded.model, vectors: embedded.vectors };
}

async function storeIngestion(result: IngestResult, vectors: number[][] | null, embeddingModel: string | null) {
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
      await writeChunks(tx, doc.id, result.chunks, vectors);
    },
    { timeout: 60_000, maxWait: 15_000 },
  );
}

/**
 * Replaces a document's chunks (`vectors[i]` belongs to `chunks[i]`). Without vectors the chunks are
 * stored for full-text search only; the `search` column is generated by Postgres either way.
 */
export async function writeChunks(tx: Prisma.TransactionClient, documentId: string, rawChunks: ChunkDraft[], allVectors: number[][] | null) {
  await tx.chunk.deleteMany({ where: { documentId } });
  if (!rawChunks.length) return;
  const allChunks = rawChunks.map((c) => ({ ...c, text: cleanText(c.text) }));

  // A passage that repeats within one source (running headers, repeated abstracts) is stored once.
  const seenHashes = new Set<string>();
  const keep = allChunks.map((c) => {
    if (!c.text.trim()) return null;
    const hash = chunkTextHash(c.text);
    if (seenHashes.has(hash)) return null;
    seenHashes.add(hash);
    return hash;
  });
  let chunks = allChunks.filter((_, i) => keep[i]);
  let hashes = keep.filter((h): h is string => h !== null);
  let vectors = allVectors?.length ? allVectors.filter((_, i) => keep[i]) : allVectors;
  if (!chunks.length) return;

  const toRow = (c: ChunkDraft, i: number) => ({
    documentId,
    index: c.index,
    page: c.page,
    pageEnd: c.pageEnd,
    section: c.section,
    text: c.text,
    tokenCount: c.tokenCount,
    textHash: hashes[i],
  });

  let created: { id: string; index: number }[];
  try {
    await tx.$executeRawUnsafe("SAVEPOINT chunk_batch");
    created = await tx.chunk.createManyAndReturn({ data: chunks.map(toRow), select: { id: true, index: true } });
  } catch {
    // One bad chunk must not fail the whole output: roll back to the savepoint and save chunk by chunk.
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT chunk_batch");
    created = [];
    const okChunks: ChunkDraft[] = [];
    const okHashes: string[] = [];
    const okVectors: number[][] = [];
    for (const [i, c] of chunks.entries()) {
      try {
        await tx.$executeRawUnsafe("SAVEPOINT chunk_one");
        created.push(await tx.chunk.create({ data: toRow(c, i), select: { id: true, index: true } }));
        await tx.$executeRawUnsafe("RELEASE SAVEPOINT chunk_one");
        okChunks.push(c);
        okHashes.push(hashes[i]);
        if (vectors?.length) okVectors.push(vectors[i]);
      } catch (error) {
        await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT chunk_one");
        console.error(`writeChunks: skipped chunk ${c.index} of document ${documentId} (paper ID lookup via document)`, error);
      }
    }
    chunks = okChunks;
    hashes = okHashes;
    vectors = vectors?.length ? okVectors : vectors;
  }
  if (!vectors?.length) return;
  const vectorByIndex = new Map(chunks.map((c, i) => [c.index, vectors![i]]));
  await writeVectors(
    tx,
    created.map((c) => ({ id: c.id, vector: vectorByIndex.get(c.index)! })),
  );
}

async function writeVectors(tx: Prisma.TransactionClient, rows: { id: string; vector: number[] }[]) {
  for (let i = 0; i < rows.length; i += VECTOR_BATCH) {
    const batch = rows.slice(i, i + VECTOR_BATCH);
    const ids = batch.map((r) => r.id);
    const literals = batch.map((r) => toVectorLiteral(r.vector));
    await tx.$executeRaw`
      UPDATE "Chunk" AS c SET "embedding" = v.e::vector
      FROM unnest(${ids}::text[], ${literals}::text[]) AS v(id, e)
      WHERE c."id" = v.id`;
  }
}

/**
 * Ingests (on demand) every paper that has no usable Document yet: OA PDF text when legitimately
 * available, otherwise the abstract. When embeddings are configured, chunks are embedded before anything
 * is written, so a failed embedding leaves no half-ingested rows; otherwise they are stored for
 * full-text search only. Papers ingested earlier without (current) embeddings get them via `ensureEmbedded`.
 */
export async function ensureIngested(
  papers: Paper[],
  hooks: { onPaper?: (done: number, total: number) => void; usage: UsageRecord[] },
) {
  const docs = await db.document.findMany({
    where: { paperId: { in: papers.map((p) => p.id) } },
    select: { paperId: true, status: true, source: true, fallbackReason: true, updatedAt: true },
  });
  const byPaper = new Map(docs.map((d) => [d.paperId, d]));
  // A work held twice (a preprint and its published copy) is ingested once, as its preferred version.
  const todo = collapseDuplicatePapers(papers).papers.filter((p) => needsIngest(p, byPaper.get(p.id) ?? null));

  let done = 0;
  hooks.onPaper?.(done, todo.length);
  await forEachLimit(todo, INGEST_CONCURRENCY, async (paper) => {
    const result = await ingestPaper(toPaperMeta(paper));
    const embedded = await embedIfEnabled(
      result.chunks.map((c) => c.text),
      hooks.usage,
    );
    await storeIngestion(result, embedded?.vectors ?? null, embedded?.model ?? null);
    hooks.onPaper?.(++done, todo.length);
  });
  await ensureEmbedded(
    { paperIds: papers.map((p) => p.id) },
    hooks.usage,
  );
}

/**
 * Lazily embeds stored chunks of searchable documents that have no embeddings for the current model
 * (stored before an embedding key existed, or with another model). No-op without embeddings; a failure
 * is logged and leaves the document searchable by full text.
 */
export async function ensureEmbedded(sources: { paperIds?: string[]; fileIds?: string[] }, usage: UsageRecord[]) {
  if (!embeddingsEnabled()) return;
  const paperIds = sources.paperIds ?? [];
  const fileIds = sources.fileIds ?? [];
  if (!paperIds.length && !fileIds.length) return;
  const { model } = resolveRoute("embed");
  const docs = await db.document.findMany({
    where: {
      AND: [
        { OR: [{ paperId: { in: paperIds } }, { projectFileId: { in: fileIds } }] },
        { OR: [{ embeddingModel: null }, { embeddingModel: { not: model } }] },
        { status: { in: SEARCHABLE_STATUSES } },
      ],
    },
    select: { id: true },
  });
  for (const doc of docs) {
    try {
      const chunks = await db.chunk.findMany({ where: { documentId: doc.id }, orderBy: { index: "asc" }, select: { id: true, text: true } });
      const embedded = chunks.length ? await embedIfEnabled(chunks.map((c) => c.text), usage) : null;
      await db.$transaction(
        async (tx) => {
          if (embedded) await writeVectors(tx, chunks.map((c, i) => ({ id: c.id, vector: embedded.vectors[i] })));
          await tx.document.update({ where: { id: doc.id }, data: { embeddingModel: embedded?.model ?? model } });
        },
        { timeout: 60_000, maxWait: 15_000 },
      );
    } catch (error) {
      console.error(JSON.stringify({ event: "rag.embed_failed", documentId: doc.id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
  }
}

/** Ingestion source per paper ("pdf" | "abstract"), for labelling cached summaries. */
export async function documentSources(paperIds: string[]): Promise<Map<string, DocumentSource>> {
  const docs = await db.document.findMany({
    where: { paperId: { in: paperIds } },
    select: { paperId: true, source: true },
  });
  return new Map(docs.flatMap((d) => (d.paperId ? [[d.paperId, d.source as DocumentSource] as const] : [])));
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

/** Paper ids and `file:<projectFileId>` keys for uploaded files, as SQL array parameters. */
function splitKeys(keys: string[]) {
  return {
    ids: keys.filter((id) => fileIdOfKey(id) === null),
    fileIds: keys.map(fileIdOfKey).filter((id): id is string => id !== null),
  };
}

const toChunks = (rows: ChunkRow[]) => rows.map((r) => ({ ...r, index: Number(r.index), score: Number(r.score) }));

/**
 * Cosine similarity search restricted to the given (already ownership-checked) sources: paper ids and
 * `file:<projectFileId>` keys for uploaded files. Upload chunks come back with `paperId = file:<id>`.
 */
export const searchChunks: VectorSearchFn = async ({ embedding, paperIds, limit }) => {
  if (!paperIds.length) return [];
  const { ids, fileIds } = splitKeys(paperIds);
  const vector = toVectorLiteral(embedding);
  const rows = await db.$queryRaw<ChunkRow[]>(Prisma.sql`
    SELECT c."id" AS "chunkId", COALESCE(d."paperId", 'file:' || d."projectFileId") AS "paperId", d."source",
           c."index", c."page", c."pageEnd", c."section", c."text", c."tokenCount",
           1 - (c."embedding" <=> ${vector}::vector) AS "score"
    FROM "Chunk" c
    JOIN "Document" d ON d."id" = c."documentId"
    WHERE (d."paperId" = ANY(${ids}::text[]) OR d."projectFileId" = ANY(${fileIds}::text[]))
      AND d."status" IN ('ready', 'abstract_only')
      AND c."embedding" IS NOT NULL
    ORDER BY c."embedding" <=> ${vector}::vector
    LIMIT ${limit}
  `);
  return toChunks(rows);
};

/**
 * Full-text search on the generated `Chunk.search` column (GIN index), same source restriction as
 * `searchChunks`. Focus terms weigh twice the task-intent terms; rank is normalised to [0, 1).
 * Query strings come from `buildLexicalQuery` (letters, digits and `|` only).
 */
export const searchChunksLexical: LexicalSearchFn = async ({ query, paperIds, limit }) => {
  if (!paperIds.length || (!query.primary && !query.secondary)) return [];
  const { ids, fileIds } = splitKeys(paperIds);
  const rows = await db.$queryRaw<ChunkRow[]>(Prisma.sql`
    WITH q AS (SELECT to_tsquery('english', ${query.primary}) AS p, to_tsquery('english', ${query.secondary}) AS s)
    SELECT c."id" AS "chunkId", COALESCE(d."paperId", 'file:' || d."projectFileId") AS "paperId", d."source",
           c."index", c."page", c."pageEnd", c."section", c."text", c."tokenCount",
           (2 * ts_rank_cd(c."search", q.p, 32) + ts_rank_cd(c."search", q.s, 32)) / 3 AS "score"
    FROM "Chunk" c
    JOIN "Document" d ON d."id" = c."documentId"
    CROSS JOIN q
    WHERE (d."paperId" = ANY(${ids}::text[]) OR d."projectFileId" = ANY(${fileIds}::text[]))
      AND d."status" IN ('ready', 'abstract_only')
      AND c."search" @@ (q.p || q.s)
    ORDER BY "score" DESC, c."index" ASC
    LIMIT ${limit}
  `);
  return toChunks(rows);
};

/** First chunks of each source: abstract / introduction / background sections first, then document order. */
export const leadChunks: LeadChunksFn = async ({ paperIds, perPaper }) => {
  if (!paperIds.length || perPaper < 1) return [];
  const { ids, fileIds } = splitKeys(paperIds);
  const rows = await db.$queryRaw<ChunkRow[]>(Prisma.sql`
    SELECT "chunkId", "paperId", "source", "index", "page", "pageEnd", "section", "text", "tokenCount", 0::float8 AS "score"
    FROM (
      SELECT c."id" AS "chunkId", COALESCE(d."paperId", 'file:' || d."projectFileId") AS "paperId", d."source",
             c."index", c."page", c."pageEnd", c."section", c."text", c."tokenCount",
             row_number() OVER (
               PARTITION BY c."documentId"
               ORDER BY CASE WHEN c."section" ~* '(abstract|summary|introduction|background)' THEN 0 ELSE 1 END, c."index"
             ) AS rn
      FROM "Chunk" c
      JOIN "Document" d ON d."id" = c."documentId"
      WHERE (d."paperId" = ANY(${ids}::text[]) OR d."projectFileId" = ANY(${fileIds}::text[]))
        AND d."status" IN ('ready', 'abstract_only')
    ) t
    WHERE rn <= ${perPaper}
    ORDER BY "paperId", rn
  `);
  return toChunks(rows);
};

/** Every stored chunk of the given (already ownership-checked) uploaded files, in document order. */
export async function fileChunks(fileIds: string[]): Promise<ContextChunk[]> {
  if (!fileIds.length) return [];
  const rows = await db.chunk.findMany({
    where: { document: { projectFileId: { in: fileIds }, status: { in: SEARCHABLE_STATUSES } } },
    orderBy: [{ documentId: "asc" }, { index: "asc" }],
    select: {
      id: true,
      index: true,
      page: true,
      pageEnd: true,
      section: true,
      text: true,
      tokenCount: true,
      document: { select: { projectFileId: true } },
    },
  });
  return rows.map((r) => ({
    chunkId: r.id,
    paperId: fileSourceKey(r.document.projectFileId ?? ""),
    source: "upload" as const,
    index: r.index,
    page: r.page,
    pageEnd: r.pageEnd,
    section: r.section,
    text: r.text,
    tokenCount: r.tokenCount,
  }));
}

/** Retrieval over the stored index: full text always, plus vectors when embeddings are configured. */
export function retrievalBackend(usage: UsageRecord[]): RetrievalBackend {
  const backend: RetrievalBackend = { lexicalSearch: searchChunksLexical, leadChunks };
  if (!embeddingsEnabled()) return backend;
  return {
    ...backend,
    vector: {
      search: searchChunks,
      embedQuery: async (text) => {
        const vector = await embedQuery(text);
        usage.push({
          task: "embed",
          provider: "openai",
          model: resolveRoute("embed").model,
          inputTokens: Math.ceil(text.length / 4),
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        });
        return vector;
      },
    },
  };
}
