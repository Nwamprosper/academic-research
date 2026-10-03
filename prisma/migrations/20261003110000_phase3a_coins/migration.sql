-- Phase 3A: plans, coins, email verification (generated with prisma migrate diff, backfill hand-written)

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerified" TIMESTAMP(3),
ADD COLUMN     "freeDocumentType" TEXT,
ADD COLUMN     "planRenewsAt" TIMESTAMP(3),
ADD COLUMN     "planStatus" TEXT NOT NULL DEFAULT 'active',
ADD COLUMN     "storageBytesUsed" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Generation" ADD COLUMN     "coinAction" TEXT,
ADD COLUMN     "coinCost" INTEGER;

-- AlterTable
ALTER TABLE "UsageEvent" ADD COLUMN     "costUsd" DECIMAL(10,6);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanConfig" (
    "id" TEXT NOT NULL,
    "priceKobo" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "dailyCap" INTEGER,
    "monthlyPool" INTEGER,
    "freeWallet" INTEGER,
    "topicLimit" INTEGER,
    "documentKinds" TEXT[],
    "uploadKinds" TEXT[],
    "pdfPerMonth" INTEGER NOT NULL DEFAULT 0,
    "imagesPerMonth" INTEGER NOT NULL DEFAULT 0,
    "filesPerMonth" INTEGER NOT NULL DEFAULT 0,
    "maxFileBytes" INTEGER NOT NULL DEFAULT 0,
    "maxImageBytes" INTEGER NOT NULL DEFAULT 0,
    "maxPdfPages" INTEGER NOT NULL DEFAULT 0,
    "storageQuotaBytes" BIGINT NOT NULL DEFAULT 0,
    "canExport" BOOLEAN NOT NULL DEFAULT false,
    "freeDocumentShort" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionCost" (
    "action" TEXT NOT NULL,
    "coins" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActionCost_pkey" PRIMARY KEY ("action")
);

-- CreateTable
CREATE TABLE "CoinWallet" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "dailyBalance" INTEGER NOT NULL DEFAULT 0,
    "monthBalance" INTEGER NOT NULL DEFAULT 0,
    "freeBalance" INTEGER NOT NULL DEFAULT 0,
    "spentToday" INTEGER NOT NULL DEFAULT 0,
    "spentMonth" INTEGER NOT NULL DEFAULT 0,
    "spentTotal" INTEGER NOT NULL DEFAULT 0,
    "lastDailyRefillAt" TIMESTAMP(3),
    "monthResetAt" TIMESTAMP(3),
    "freeGranted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoinWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoinTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "coins" INTEGER NOT NULL,
    "balanceAfter" JSONB NOT NULL,
    "generationId" TEXT,
    "projectFileId" TEXT,
    "usageEventId" TEXT,
    "apiCostUsd" DECIMAL(10,6),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoinTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_tokenHash_key" ON "VerificationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "VerificationToken_userId_createdAt_idx" ON "VerificationToken"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CoinWallet_userId_key" ON "CoinWallet"("userId");

-- CreateIndex
CREATE INDEX "CoinTransaction_userId_createdAt_idx" ON "CoinTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CoinTransaction_generationId_idx" ON "CoinTransaction"("generationId");

-- AddForeignKey
ALTER TABLE "VerificationToken" ADD CONSTRAINT "VerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinWallet" ADD CONSTRAINT "CoinWallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinTransaction" ADD CONSTRAINT "CoinTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: accounts created before email verification existed are grandfathered as verified
-- (Google-linked users are verified by the provider; credential users predate verification).
UPDATE "User" SET "emailVerified" = now() WHERE "emailVerified" IS NULL AND "email" IS NOT NULL;