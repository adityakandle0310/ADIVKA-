CREATE TYPE "AuthTokenPurpose" AS ENUM (
  'EMAIL_VERIFICATION',
  'PHONE_VERIFICATION',
  'PASSWORD_RECOVERY'
);

ALTER TABLE "users"
  ADD COLUMN "password_hash" TEXT,
  ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "email_verified_at" TIMESTAMPTZ(3),
  ADD COLUMN "phone_verified_at" TIMESTAMPTZ(3),
  ADD COLUMN "pending_phone" TEXT;

CREATE TABLE "account_auth_tokens" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "purpose" "AuthTokenPurpose" NOT NULL,
  "target" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "consumed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_auth_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_auth_tokens_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "account_auth_tokens_token_hash_key" ON "account_auth_tokens"("token_hash");
CREATE INDEX "account_auth_tokens_user_id_purpose_created_at_idx"
  ON "account_auth_tokens"("user_id", "purpose", "created_at");
CREATE INDEX "account_auth_tokens_purpose_expires_at_idx"
  ON "account_auth_tokens"("purpose", "expires_at");
