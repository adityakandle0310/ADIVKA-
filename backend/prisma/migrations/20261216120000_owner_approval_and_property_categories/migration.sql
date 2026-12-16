CREATE TYPE "PropertyCategory" AS ENUM (
  'HOTEL',
  'RESORT',
  'HOMESTAY',
  'GUEST_HOUSE',
  'HOSTEL',
  'APARTMENT',
  'VILLA'
);

ALTER TABLE "properties"
  ADD COLUMN "category" "PropertyCategory";

ALTER TABLE "bookings"
  ADD COLUMN "paymentDeadline" TIMESTAMPTZ(3);

ALTER TYPE "PaymentStatus" ADD VALUE 'EXPIRED' BEFORE 'REFUND_PENDING';

CREATE INDEX "properties_status_category_idx"
  ON "properties"("status", "category");

CREATE INDEX "bookings_status_approvalDeadline_idx"
  ON "bookings"("status", "approvalDeadline");
