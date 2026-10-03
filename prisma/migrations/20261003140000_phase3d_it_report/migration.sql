-- AlterTable
ALTER TABLE "Generation" ADD COLUMN     "parentGenerationId" TEXT,
ADD COLUMN     "section" TEXT;

-- CreateIndex
CREATE INDEX "Generation_parentGenerationId_createdAt_idx" ON "Generation"("parentGenerationId", "createdAt");

-- AddForeignKey
ALTER TABLE "Generation" ADD CONSTRAINT "Generation_parentGenerationId_fkey" FOREIGN KEY ("parentGenerationId") REFERENCES "Generation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
