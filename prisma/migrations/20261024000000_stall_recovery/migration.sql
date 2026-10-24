-- Lost hand-offs between full-document segments are counted so a document that cannot continue ends as failed.
ALTER TABLE "FullDocument" ADD COLUMN "handoffs" INTEGER NOT NULL DEFAULT 0;
