CREATE TABLE "email_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "email_events_user_id_type_dedupe_key_key" ON "email_events"("user_id", "type", "dedupe_key");
