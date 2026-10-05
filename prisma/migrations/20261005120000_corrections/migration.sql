-- AlterTable
ALTER TABLE "Generation" ADD COLUMN     "pageMap" JSONB;

-- CreateTable
CREATE TABLE "CorrectionRound" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "items" JSONB NOT NULL,
    "sections" JSONB NOT NULL,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorrectionRound_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CorrectionRound_generationId_createdAt_idx" ON "CorrectionRound"("generationId", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionRound_userId_idx" ON "CorrectionRound"("userId");

-- AddForeignKey
ALTER TABLE "CorrectionRound" ADD CONSTRAINT "CorrectionRound_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionRound" ADD CONSTRAINT "CorrectionRound_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionRound" ADD CONSTRAINT "CorrectionRound_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "Generation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
