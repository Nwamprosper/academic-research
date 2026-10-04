-- AlterTable
ALTER TABLE "FullDocument" ADD COLUMN "outputId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "FullDocument_outputId_key" ON "FullDocument"("outputId");

-- AddForeignKey
ALTER TABLE "FullDocument" ADD CONSTRAINT "FullDocument_outputId_fkey" FOREIGN KEY ("outputId") REFERENCES "Generation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
