ALTER TABLE "Figure" ADD COLUMN "sourceFileId" TEXT, ADD COLUMN "sourcePage" INTEGER;

CREATE TABLE "SourceTable" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sourceFileId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "caption" TEXT NOT NULL,
    "rows" JSONB NOT NULL,
    "credit" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SourceTable_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SourceTable_projectId_idx" ON "SourceTable"("projectId");
CREATE INDEX "SourceTable_sourceFileId_idx" ON "SourceTable"("sourceFileId");

ALTER TABLE "SourceTable" ADD CONSTRAINT "SourceTable_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SourceTable" ADD CONSTRAINT "SourceTable_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
