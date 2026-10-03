-- Phase 3C: project file uploads; upload text joins the RAG index (generated with prisma migrate diff,
-- plus the hand-written CHECK constraint at the end).

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "projectFileId" TEXT,
ALTER COLUMN "paperId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ProjectFile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "pages" INTEGER,
    "blobPath" TEXT NOT NULL,
    "blobUrl" TEXT NOT NULL DEFAULT '',
    "derivedTextPath" TEXT,
    "derivedText" TEXT,
    "summary" TEXT,
    "extractedPreview" TEXT,
    "userConfirmedText" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "coinsCharged" INTEGER NOT NULL DEFAULT 0,
    "deleteAfter" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectFile_userId_createdAt_idx" ON "ProjectFile"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectFile_projectId_idx" ON "ProjectFile"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "Document_projectFileId_key" ON "Document"("projectFileId");

-- AddForeignKey
ALTER TABLE "ProjectFile" ADD CONSTRAINT "ProjectFile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectFile" ADD CONSTRAINT "ProjectFile_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_projectFileId_fkey" FOREIGN KEY ("projectFileId") REFERENCES "ProjectFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: a document belongs to exactly one paper or one uploaded file.
ALTER TABLE "Document" ADD CONSTRAINT "Document_one_owner_check" CHECK (("paperId" IS NULL) <> ("projectFileId" IS NULL));
