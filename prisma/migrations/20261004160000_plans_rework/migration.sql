-- AlterTable
ALTER TABLE "PlanConfig" ADD COLUMN     "semesterPriceKobo" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "weeklyTopUp" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "freeBalanceCap" INTEGER,
ADD COLUMN     "documentPreview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "exportFormats" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "exportWatermark" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "versionHistory" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "CoinWallet" ADD COLUMN     "lastWeeklyTopUpAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OutputVersion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "rawContent" TEXT,
    "references" JSONB,
    "reason" TEXT NOT NULL,
    "section" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutputVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OutputVersion_generationId_createdAt_idx" ON "OutputVersion"("generationId", "createdAt");

-- CreateIndex
CREATE INDEX "OutputVersion_userId_idx" ON "OutputVersion"("userId");

-- AddForeignKey
ALTER TABLE "OutputVersion" ADD CONSTRAINT "OutputVersion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutputVersion" ADD CONSTRAINT "OutputVersion_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "Generation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
