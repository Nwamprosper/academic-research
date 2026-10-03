-- Full-text retrieval without embeddings (drafting runs on Anthropic only; embeddings are optional).
-- `prisma migrate diff` emits a plain `ADD COLUMN "search" tsvector` (and wrongly drops the HNSW index,
-- which Prisma cannot express); the generated expression and the GIN index below are hand-written.
-- Chunk."embedding" was already nullable.

-- AlterTable
ALTER TABLE "Chunk" ADD COLUMN "search" tsvector
  GENERATED ALWAYS AS (to_tsvector('english', coalesce("section", '') || ' ' || "text")) STORED;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Chunk_search_gin_idx" ON "Chunk" USING gin ("search");
