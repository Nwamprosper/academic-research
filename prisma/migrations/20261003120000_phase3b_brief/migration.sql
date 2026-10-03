-- Phase 3B: project brief, per-request instructions, one-off free upgrade screen (generated with prisma migrate diff)

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "freeUpgradePromptAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "briefConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "briefJson" JSONB,
ADD COLUMN     "briefRaw" TEXT,
ADD COLUMN     "projectType" TEXT;

-- AlterTable
ALTER TABLE "Generation" ADD COLUMN     "instructions" TEXT;
