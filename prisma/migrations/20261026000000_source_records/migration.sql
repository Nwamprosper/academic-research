-- Source records (A1): reference details, duplicate detection fields and chunk hashes. All additive and nullable.
ALTER TABLE "Paper" ADD COLUMN "publisher" TEXT,
ADD COLUMN "volume" TEXT,
ADD COLUMN "issue" TEXT,
ADD COLUMN "pages" TEXT,
ADD COLUMN "sourceType" TEXT,
ADD COLUMN "corporateAuthor" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "normTitle" TEXT,
ADD COLUMN "missingFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "possibleDuplicateOfId" TEXT;

CREATE INDEX "Paper_normTitle_idx" ON "Paper"("normTitle");

ALTER TABLE "Document" ADD COLUMN "contentHash" TEXT,
ADD COLUMN "duplicateOfId" TEXT,
ADD COLUMN "sourceMeta" JSONB;

CREATE INDEX "Document_contentHash_idx" ON "Document"("contentHash");

ALTER TABLE "Chunk" ADD COLUMN "textHash" TEXT;
