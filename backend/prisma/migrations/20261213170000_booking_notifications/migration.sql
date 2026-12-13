CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED', 'SKIPPED');

ALTER TABLE "notifications"
  ADD COLUMN "idempotency_key" TEXT,
  ADD COLUMN "delivery_status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "processing_at" TIMESTAMPTZ(3),
  ADD COLUMN "delivered_at" TIMESTAMPTZ(3),
  ADD COLUMN "failure_code" TEXT;

CREATE UNIQUE INDEX "notifications_idempotency_key_key"
  ON "notifications"("idempotency_key");
CREATE INDEX "notifications_delivery_status_created_at_idx"
  ON "notifications"("delivery_status", "createdAt");
