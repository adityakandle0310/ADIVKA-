ALTER TABLE "refunds"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "idempotencyHash" TEXT;

CREATE UNIQUE INDEX "refunds_idempotencyKey_key"
  ON "refunds"("idempotencyKey");
