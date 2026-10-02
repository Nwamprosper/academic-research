-- AlterTable
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "passwordHash" DROP NOT NULL,
ADD COLUMN "image" TEXT;

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: backfill with the same rule as normalizeTopic() in src/lib/topic.ts
ALTER TABLE "Project" ADD COLUMN "topicKey" TEXT;
UPDATE "Project" SET "topicKey" = lower(regexp_replace(regexp_replace(trim("topic"), '\s+', ' ', 'g'), '[\s.?!,;:]+$', ''));
ALTER TABLE "Project" ALTER COLUMN "topicKey" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Project_userId_topicKey_idx" ON "Project"("userId", "topicKey");
