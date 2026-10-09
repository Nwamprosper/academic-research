-- AlterTable
ALTER TABLE "Paper" ADD COLUMN     "authorCountries" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "isRetracted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "SavedPaper" ADD COLUMN     "reason" TEXT,
ADD COLUMN     "tier" TEXT NOT NULL DEFAULT 'core';

-- CreateTable
CREATE TABLE "PaperShortlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "focus" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "items" JSONB NOT NULL,
    "approved" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "PaperShortlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedPaper_projectId_tier_idx" ON "SavedPaper"("projectId", "tier");

-- CreateIndex
CREATE INDEX "PaperShortlist_projectId_createdAt_idx" ON "PaperShortlist"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "PaperShortlist_userId_createdAt_idx" ON "PaperShortlist"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "PaperShortlist" ADD CONSTRAINT "PaperShortlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperShortlist" ADD CONSTRAINT "PaperShortlist_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
