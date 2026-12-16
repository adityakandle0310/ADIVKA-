ALTER TABLE "notifications"
  ADD COLUMN "processing_token" UUID,
  ADD COLUMN "recovery_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "last_recovered_at" TIMESTAMPTZ(3),
  ADD COLUMN "email_first_attempt_at" TIMESTAMPTZ(3);

-- Existing pending/processing rows with attempts may already have reached Resend.
-- Use their earliest local timestamp as a conservative idempotency-window anchor.
UPDATE "notifications"
SET "email_first_attempt_at" = CASE
  WHEN "delivery_status" = 'PROCESSING' AND "processing_at" IS NOT NULL THEN "processing_at"
  ELSE "createdAt"
END
WHERE "email_first_attempt_at" IS NULL
  AND "attempts" > 0
  AND "delivery_status" IN ('PROCESSING', 'PENDING');
