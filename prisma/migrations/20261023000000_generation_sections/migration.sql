-- Resumable generation: per-section saves, a heartbeat and an attempts counter.
ALTER TABLE "Generation" ADD COLUMN "lastHeartbeat" TIMESTAMP(3),
ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "GenerationSection" (
    "id" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "content" TEXT,
    "rawContent" TEXT,
    "citations" JSONB,
    "validation" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GenerationSection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GenerationSection_generationId_index_key" ON "GenerationSection"("generationId", "index");

ALTER TABLE "GenerationSection" ADD CONSTRAINT "GenerationSection_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "Generation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
