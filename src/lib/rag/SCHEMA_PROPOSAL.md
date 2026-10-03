# Phase 2 schema (Document, Chunk, Generation, GenerationCitation, UsageEvent)

**Implemented (Oct 3, 2026, commit `c605078`).** Kept as design notes for the vector layer. The
source of truth is now `prisma/schema.prisma` and the migration
`prisma/migrations/20261003090000_phase2_rag` (extension and HNSW index included); the vector
search below lives in `src/lib/generation/store.ts` (`searchChunks`). The final schema differs in
small ways (e.g. `Generation.question` for Q&A); check the schema before relying on the snippets.
Phase 3 models are planned in `cursor.md` ("Phase 3 (next)").

The library code in `src/lib/ai` and `src/lib/rag` is DB-agnostic. Vector size is **1536**
(`text-embedding-3-small`, `OPENAI_EMBEDDING_DIMENSIONS` default). If the dimension env var is
changed, the column type and index must change with it (and all chunks re-embedded).

## Prisma models (add to `prisma/schema.prisma`)

```prisma
/// One ingestion per paper (shared across users: OA text and abstracts are public).
/// Re-ingesting (e.g. abstract -> pdf once an OA PDF appears) replaces the row's chunks.
model Document {
  id             String    @id @default(cuid())
  paperId        String    @unique
  /// "pdf" | "abstract"
  source         String
  /// "pending" | "ready" | "abstract_only" | "no_text" | "failed"
  status         String    @default("pending")
  /// FallbackReason from src/lib/rag/ingest.ts when full text was not used
  fallbackReason String?
  pageCount      Int?
  referencesRemoved Boolean @default(false)
  embeddingModel String?
  extractedAt    DateTime?
  error          String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  paper  Paper   @relation(fields: [paperId], references: [id], onDelete: Cascade)
  chunks Chunk[]

  @@index([status])
}

model Chunk {
  id         String  @id @default(cuid())
  documentId String
  /// 0-based; rendered as `c{index}` in source ids like [P3:c12 p.5]
  index      Int
  page       Int?
  pageEnd    Int?
  section    String?
  text       String
  tokenCount Int
  embedding  Unsupported("vector(1536)")?
  createdAt  DateTime @default(now())

  document  Document             @relation(fields: [documentId], references: [id], onDelete: Cascade)
  citations GenerationCitation[]

  @@unique([documentId, index])
}

/// A saved AI output. Private to the user.
model Generation {
  id            String   @id @default(cuid())
  userId        String
  projectId     String
  /// TaskKind from src/lib/ai/models.ts
  task          String
  /// e.g. "basic" | "detailed" | "academic" for summaries; null otherwise
  format        String?
  provider      String
  model         String
  promptVersion String
  /// outputCacheKey() from src/lib/ai/prompts; reuse summaries for same paper+format+model+version
  cacheKey      String?
  /// "pending" | "streaming" | "validating" | "complete" | "flagged" | "failed"
  status        String   @default("pending")
  /// Rendered markdown (author-year citations) or JSON string for structured outputs
  content       String?
  /// Raw model output with [P#:c# p.#] markers, kept for re-rendering and audits
  rawContent    String?
  references    Json?
  inputPaperIds String[]
  inputTokens   Int      @default(0)
  outputTokens  Int      @default(0)
  cacheReadTokens  Int   @default(0)
  cacheWriteTokens Int   @default(0)
  costEstimateUsd  Decimal? @db.Decimal(10, 6)
  /// CitationReport (without `markers` if size matters)
  validation    Json?
  regenerated   Boolean  @default(false)
  latencyMs     Int?
  error         String?
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  user      User                 @relation(fields: [userId], references: [id], onDelete: Cascade)
  project   Project              @relation(fields: [projectId], references: [id], onDelete: Cascade)
  citations GenerationCitation[]

  @@index([userId, createdAt])
  @@index([projectId, createdAt])
  @@index([cacheKey])
}

model GenerationCitation {
  id           String  @id @default(cuid())
  generationId String
  paperId      String
  chunkId      String?
  page         Int?
  /// The marker as written by the model, e.g. "P3:c12 p.5"
  marker       String
  valid        Boolean

  generation Generation @relation(fields: [generationId], references: [id], onDelete: Cascade)
  paper      Paper      @relation(fields: [paperId], references: [id], onDelete: Cascade)
  chunk      Chunk?     @relation(fields: [chunkId], references: [id], onDelete: SetNull)

  @@index([generationId])
}

model UsageEvent {
  id           String   @id @default(cuid())
  userId       String
  task         String
  provider     String
  model        String
  inputTokens  Int      @default(0)
  outputTokens Int      @default(0)
  cacheReadTokens Int   @default(0)
  generationId String?
  createdAt    DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt])
}
```

Back-relations to add: `Paper { document Document? citations GenerationCitation[] }`,
`User { generations Generation[] usageEvents UsageEvent[] }`, `Project { generations Generation[] }`.

`GenerationCitation.paperId` must only reference papers picked in the generation's project;
`renderCitations` / `validateCitations` already reject anything else, and rows come from
`CitationReport.rows` (insert only rows with a non-null `paperId`).

## Migration SQL

The applied migration contains (Prisma cannot express the extension or the HNSW index):

```sql
-- First statement of the migration (Neon supports pgvector; docker image is pgvector/pgvector:pg16)
CREATE EXTENSION IF NOT EXISTS vector;

-- ... Prisma-generated CREATE TABLE statements ...
-- "Chunk"."embedding" is generated as: "embedding" vector(1536)

-- Cosine HNSW index (embeddings from OpenAI are normalised; cosine is the standard choice)
CREATE INDEX IF NOT EXISTS "Chunk_embedding_hnsw_idx"
  ON "Chunk" USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
```

## Raw queries

Insert / update a chunk embedding (use `toVectorLiteral()` from `src/lib/ai/embeddings.ts`):

```ts
await db.$executeRaw`UPDATE "Chunk" SET "embedding" = ${toVectorLiteral(vec)}::vector WHERE "id" = ${chunkId}`;
```

Similarity search restricted to the project's picks — this is the `VectorSearchFn` for
`retrieveChunks()` in `src/lib/rag/retrieve.ts`:

```ts
import { Prisma } from "@/generated/prisma/client";
import type { VectorSearchFn } from "@/lib/rag/retrieve";

export const searchChunks: VectorSearchFn = async ({ embedding, paperIds, limit }) => {
  const rows = await db.$queryRaw<
    {
      chunkId: string; paperId: string; source: "pdf" | "abstract"; index: number;
      page: number | null; pageEnd: number | null; section: string | null;
      text: string; tokenCount: number; score: number;
    }[]
  >(Prisma.sql`
    SELECT c."id" AS "chunkId", d."paperId", d."source", c."index", c."page", c."pageEnd",
           c."section", c."text", c."tokenCount",
           1 - (c."embedding" <=> ${toVectorLiteral(embedding)}::vector) AS "score"
    FROM "Chunk" c
    JOIN "Document" d ON d."id" = c."documentId"
    WHERE d."paperId" = ANY(${paperIds}::text[])
      AND d."status" IN ('ready', 'abstract_only')
      AND c."embedding" IS NOT NULL
    ORDER BY c."embedding" <=> ${toVectorLiteral(embedding)}::vector
    LIMIT ${limit}
  `);
  return rows.map((r) => ({ ...r, score: Number(r.score) }));
};
```

Picks are a small set (tens of papers, a few thousand chunks), so Postgres may choose an exact
scan, which is fine. If the HNSW index is used with the `paperId` filter and returns too few rows,
run `SET LOCAL hnsw.iterative_scan = relaxed_order;` (pgvector >= 0.8) in the same transaction, or
raise `hnsw.ef_search`.

Daily usage (soft limits, later enforced by plan):

```sql
SELECT task, SUM("inputTokens") AS input, SUM("outputTokens") AS output
FROM "UsageEvent"
WHERE "userId" = $1 AND "createdAt" >= now() - interval '1 day'
GROUP BY task;
```
