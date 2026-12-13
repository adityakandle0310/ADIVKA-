CREATE TYPE "BedType" AS ENUM (
  'SINGLE',
  'DOUBLE',
  'QUEEN',
  'KING',
  'TWIN',
  'BUNK',
  'SOFA_BED',
  'OTHER'
);

ALTER TABLE "room_types"
  ADD COLUMN "bed_type" "BedType",
  ADD COLUMN "bed_count" INTEGER,
  ADD COLUMN "amenities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "room_types_bed_count_range_check"
    CHECK ("bed_count" IS NULL OR "bed_count" BETWEEN 1 AND 8);

CREATE TABLE "property_policies" (
  "id" UUID NOT NULL,
  "property_id" UUID NOT NULL,
  "check_in_from" VARCHAR(5),
  "check_in_until" VARCHAR(5),
  "check_out_by" VARCHAR(5),
  "minimum_guest_age" INTEGER,
  "children_allowed" BOOLEAN,
  "pets_allowed" BOOLEAN,
  "smoking_allowed" BOOLEAN,
  "parties_allowed" BOOLEAN,
  "quiet_hours_start" VARCHAR(5),
  "quiet_hours_end" VARCHAR(5),
  "requires_government_id" BOOLEAN,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "property_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "property_policies_property_id_fkey"
    FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "property_policies_minimum_guest_age_range_check"
    CHECK ("minimum_guest_age" IS NULL OR "minimum_guest_age" BETWEEN 0 AND 100)
);

CREATE UNIQUE INDEX "property_policies_property_id_key" ON "property_policies"("property_id");

CREATE TABLE "property_cancellation_rules" (
  "id" UUID NOT NULL,
  "property_policy_id" UUID NOT NULL,
  "hours_before_check_in" INTEGER NOT NULL,
  "refund_basis_points" INTEGER NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "property_cancellation_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "property_cancellation_rules_policy_id_fkey"
    FOREIGN KEY ("property_policy_id") REFERENCES "property_policies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "property_cancellation_rules_hours_check"
    CHECK ("hours_before_check_in" BETWEEN 0 AND 720),
  CONSTRAINT "property_cancellation_rules_refund_check"
    CHECK ("refund_basis_points" BETWEEN 0 AND 10000)
);

CREATE UNIQUE INDEX "property_cancellation_rules_policy_hours_key"
  ON "property_cancellation_rules"("property_policy_id", "hours_before_check_in");
CREATE INDEX "property_cancellation_rules_policy_sort_idx"
  ON "property_cancellation_rules"("property_policy_id", "sort_order");

ALTER TABLE "bookings" ADD COLUMN "policy_snapshot" JSONB;
ALTER TABLE "booking_lines" ADD COLUMN "room_snapshot" JSONB;
