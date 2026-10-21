CREATE TABLE "AdminStaff" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "AdminStaff_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminStaff_email_key" ON "AdminStaff"("email");
