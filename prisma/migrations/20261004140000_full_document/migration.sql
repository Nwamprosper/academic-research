-- AlterTable
ALTER TABLE "ProjectFile" ADD COLUMN     "formatDiff" JSONB,
ADD COLUMN     "role" TEXT NOT NULL DEFAULT 'material';

-- CreateTable
CREATE TABLE "FullDocument" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workType" TEXT NOT NULL,
    "templateSnapshot" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'setup',
    "higherDegree" BOOLEAN NOT NULL DEFAULT false,
    "coinAction" TEXT NOT NULL,
    "coinsReserved" INTEGER NOT NULL DEFAULT 0,
    "coinsCharged" INTEGER NOT NULL DEFAULT 0,
    "setup" JSONB NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "FullDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentSegment" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "generationId" TEXT,
    "uploadFileIds" TEXT[],
    "content" TEXT,
    "rawContent" TEXT,
    "references" JSONB,
    "memory" JSONB,
    "checks" JSONB,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentSegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FullDocument_projectId_idx" ON "FullDocument"("projectId");

-- CreateIndex
CREATE INDEX "FullDocument_userId_createdAt_idx" ON "FullDocument"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "FullDocument_status_updatedAt_idx" ON "FullDocument"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "DocumentSegment_documentId_order_idx" ON "DocumentSegment"("documentId", "order");

-- CreateIndex
CREATE INDEX "DocumentSegment_status_updatedAt_idx" ON "DocumentSegment"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "DocumentSegment_generationId_idx" ON "DocumentSegment"("generationId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSegment_documentId_key_key" ON "DocumentSegment"("documentId", "key");

-- CreateIndex
CREATE INDEX "ProjectFile_projectId_role_idx" ON "ProjectFile"("projectId", "role");

-- AddForeignKey
ALTER TABLE "FullDocument" ADD CONSTRAINT "FullDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FullDocument" ADD CONSTRAINT "FullDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSegment" ADD CONSTRAINT "DocumentSegment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "FullDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSegment" ADD CONSTRAINT "DocumentSegment_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "Generation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
