-- Add idempotency support for retried administrator commission-rule creation.
ALTER TABLE "commission_rules"
ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "idempotencyHash" TEXT;

CREATE UNIQUE INDEX "commission_rules_idempotencyKey_key"
ON "commission_rules"("idempotencyKey");
