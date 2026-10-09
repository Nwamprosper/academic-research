-- CreateTable
CREATE TABLE "Figure" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "fileId" TEXT,
    "pendingFileId" TEXT,
    "caption" TEXT NOT NULL DEFAULT '',
    "suggestedCaption" TEXT,
    "captionConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "credit" TEXT,
    "rightsConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "chapter" INTEGER,
    "placement" TEXT,
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "width" INTEGER,
    "height" INTEGER,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Figure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Figure_projectId_order_idx" ON "Figure"("projectId", "order");

-- CreateIndex
CREATE INDEX "Figure_fileId_idx" ON "Figure"("fileId");

-- CreateIndex
CREATE INDEX "Figure_pendingFileId_idx" ON "Figure"("pendingFileId");

-- AddForeignKey
ALTER TABLE "Figure" ADD CONSTRAINT "Figure_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Figure" ADD CONSTRAINT "Figure_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
