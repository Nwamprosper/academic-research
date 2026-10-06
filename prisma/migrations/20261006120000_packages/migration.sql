-- The coin history becomes the ledger (rows kept: their API costs calibrate the new coin prices).
ALTER TABLE "CoinTransaction" RENAME TO "CoinLedger";
ALTER TABLE "CoinLedger" RENAME CONSTRAINT "CoinTransaction_pkey" TO "CoinLedger_pkey";
ALTER TABLE "CoinLedger" RENAME CONSTRAINT "CoinTransaction_userId_fkey" TO "CoinLedger_userId_fkey";
ALTER INDEX "CoinTransaction_userId_createdAt_idx" RENAME TO "CoinLedger_userId_createdAt_idx";
ALTER INDEX "CoinTransaction_generationId_idx" RENAME TO "CoinLedger_generationId_idx";
ALTER TABLE "CoinLedger" ADD COLUMN "reason" TEXT NOT NULL DEFAULT 'spend',
ADD COLUMN "entitlementId" TEXT,
ADD COLUMN "referenceId" TEXT;
UPDATE "CoinLedger" SET "reason" = CASE WHEN "coins" < 0 THEN 'spend' WHEN "action" = 'grant' THEN 'grant' ELSE 'reset' END;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "graceUntil" TIMESTAMP(3),
ADD COLUMN     "lapsedAt" TIMESTAMP(3),
ADD COLUMN     "lastActiveAt" TIMESTAMP(3),
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "phoneVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "publicCode" TEXT,
ADD COLUMN     "referralCode" TEXT,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "retentionNotice" INTEGER,
ADD COLUMN     "reverifyRequiredAt" TIMESTAMP(3),
ADD COLUMN     "role" TEXT NOT NULL DEFAULT 'user',
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PlanConfig" DROP COLUMN "currency",
DROP COLUMN "dailyCap",
DROP COLUMN "freeBalanceCap",
DROP COLUMN "monthlyPool",
DROP COLUMN "priceKobo",
DROP COLUMN "semesterPriceKobo",
DROP COLUMN "topicLimit",
DROP COLUMN "weeklyTopUp",
ADD COLUMN     "slideCap" INTEGER;

-- AlterTable
ALTER TABLE "CoinWallet" DROP COLUMN "dailyBalance",
DROP COLUMN "freeBalance",
DROP COLUMN "lastDailyRefillAt",
DROP COLUMN "lastWeeklyTopUpAt",
DROP COLUMN "plan",
DROP COLUMN "spentToday",
ADD COLUMN     "balance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cycleCoins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthlyPool" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reminderLevel" INTEGER;

-- AlterTable
ALTER TABLE "Export" ADD COLUMN     "watermarkId" TEXT;

-- CreateTable
CREATE TABLE "PackageConfig" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "priceMinor" INTEGER NOT NULL,
    "coins" INTEGER NOT NULL,
    "mainActions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "processorPlanId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PackageConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PricingConfig" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PricingConfig_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "processor" TEXT NOT NULL DEFAULT 'flutterwave',
    "status" TEXT NOT NULL DEFAULT 'active',
    "processorSubscriptionId" TEXT,
    "processorPlanId" TEXT,
    "customerEmail" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "kind" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "subtotalMinor" INTEGER NOT NULL,
    "discountType" TEXT,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "creditMinor" INTEGER NOT NULL DEFAULT 0,
    "vatMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL,
    "coins" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "processor" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "referralCode" TEXT,
    "groupId" TEXT,
    "groupSeatId" TEXT,
    "termsAcceptedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "fulfilledAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "orderId" TEXT,
    "subscriptionId" TEXT,
    "reference" TEXT NOT NULL,
    "processor" TEXT NOT NULL,
    "processorTxId" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "vatMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "purpose" TEXT NOT NULL DEFAULT 'order',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "channel" TEXT,
    "payerFingerprint" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "processor" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entitlement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "coinsGranted" INTEGER NOT NULL,
    "orderId" TEXT,
    "groupSeatId" TEXT,
    "subscriptionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Group" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "creatorId" TEXT,
    "packageId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "paidCount" INTEGER NOT NULL DEFAULT 0,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "flagReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupSeat" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "orderId" TEXT,
    "paidAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3),
    "phone" TEXT,
    "payerFingerprint" TEXT,
    "deviceId" TEXT,
    "ipHash" TEXT,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GroupSeat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeatAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhoneCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "pinId" TEXT,
    "codeHash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhoneCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "referredId" TEXT NOT NULL,
    "orderId" TEXT,
    "commissionKobo" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'signed_up',
    "voidReason" TEXT,
    "creditableAt" TIMESTAMP(3),
    "creditedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletCredit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountKobo" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "referenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceKey" TEXT NOT NULL,
    "browserId" TEXT,
    "label" TEXT,
    "ipHash" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoinLedger_note_idx" ON "CoinLedger"("note");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_processorSubscriptionId_key" ON "Subscription"("processorSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_userId_status_idx" ON "Subscription"("userId", "status");

-- CreateIndex
CREATE INDEX "Subscription_customerEmail_idx" ON "Subscription"("customerEmail");

-- CreateIndex
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

-- CreateIndex
CREATE INDEX "Payment_userId_createdAt_idx" ON "Payment"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_eventKey_key" ON "WebhookEvent"("eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "Entitlement_groupSeatId_key" ON "Entitlement"("groupSeatId");

-- CreateIndex
CREATE INDEX "Entitlement_userId_status_idx" ON "Entitlement"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Group_code_key" ON "Group"("code");

-- CreateIndex
CREATE INDEX "Group_status_expiresAt_idx" ON "Group"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Group_creatorId_createdAt_idx" ON "Group"("creatorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GroupSeat_seatId_key" ON "GroupSeat"("seatId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupSeat_orderId_key" ON "GroupSeat"("orderId");

-- CreateIndex
CREATE INDEX "GroupSeat_userId_idx" ON "GroupSeat"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupSeat_groupId_userId_key" ON "GroupSeat"("groupId", "userId");

-- CreateIndex
CREATE INDEX "SeatAttempt_userId_createdAt_idx" ON "SeatAttempt"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PhoneCode_userId_createdAt_idx" ON "PhoneCode"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_referredId_key" ON "Referral"("referredId");

-- CreateIndex
CREATE INDEX "Referral_referrerId_createdAt_idx" ON "Referral"("referrerId", "createdAt");

-- CreateIndex
CREATE INDEX "Referral_status_creditableAt_idx" ON "Referral"("status", "creditableAt");

-- CreateIndex
CREATE INDEX "WalletCredit_userId_createdAt_idx" ON "WalletCredit"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserDevice_deviceKey_key" ON "UserDevice"("deviceKey");

-- CreateIndex
CREATE INDEX "UserDevice_userId_revokedAt_idx" ON "UserDevice"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "UserDevice_browserId_idx" ON "UserDevice"("browserId");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "User_publicCode_key" ON "User"("publicCode");

-- CreateIndex
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");

-- CreateIndex
CREATE UNIQUE INDEX "Export_watermarkId_key" ON "Export"("watermarkId");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupSeat" ADD CONSTRAINT "GroupSeat_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupSeat" ADD CONSTRAINT "GroupSeat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatAttempt" ADD CONSTRAINT "SeatAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhoneCode" ADD CONSTRAINT "PhoneCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredId_fkey" FOREIGN KEY ("referredId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletCredit" ADD CONSTRAINT "WalletCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDevice" ADD CONSTRAINT "UserDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Packages replace the monthly plans. No payment was ever taken, so plans set by hand return to Free,
-- wallets start again (the 150 free coins are granted on the next read) and the old plan rows and coin
-- costs (old coin scale) are replaced by the new defaults when the billing seed runs.
UPDATE "User" SET "plan" = 'free', "planStatus" = 'active', "planRenewsAt" = NULL;
UPDATE "CoinWallet" SET "balance" = 0, "monthBalance" = 0, "monthlyPool" = 0, "monthResetAt" = NULL, "spentMonth" = 0, "freeGranted" = false, "cycleCoins" = 0, "reminderLevel" = NULL;
-- The old rows stay for cost calibration; one closing row per user brings each ledger sum to the zeroed
-- wallet, so the nightly ledger check compares like with like from here on.
INSERT INTO "CoinLedger" ("id", "userId", "action", "reason", "coins", "balanceAfter", "note")
SELECT gen_random_uuid()::text, "userId", 'adjust', 'adjust', -SUM("coins"), '{"balance":0,"month":0}'::jsonb, 'migration:packages'
FROM "CoinLedger" GROUP BY "userId" HAVING SUM("coins") <> 0;
DELETE FROM "PlanConfig" WHERE "id" IN ('student', 'pro');
DELETE FROM "ActionCost";