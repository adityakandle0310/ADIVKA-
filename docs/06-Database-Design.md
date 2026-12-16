# ADIVKA — Database Design

**Document status:** Requirements baseline v1.1
**Business decisions:** Confirmed 2026-12-01
**Database:** PostgreSQL 16+
**ORM and data access:** Prisma
**Launch market:** India

## Confirmed Business Decisions

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. Initial currency, payment methods, tax configuration, operational workflows, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their properties subject to ADIVKA policies and administrator oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. Each property or applicable booking policy must define the confirmation mode, and the backend must enforce it.
- **Revenue model:** Commission on bookings. Authorized administrators can configure commission rates and calculation bases. Applicable commission terms must be snapshotted on each booking. Owner subscription revenue is not part of the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Database Design Principles

The database design follows these principles:

1. Use PostgreSQL as the primary relational database.
2. Use Prisma as the ORM and schema-management tool.
3. Use foreign keys and relational constraints to maintain referential integrity.
4. Use database transactions for operations involving multiple related records.
5. Store immutable booking-time snapshots for prices, policies, property and room details, and commission terms.
6. Use unique constraints and indexes to protect data integrity and support query performance.
7. Use idempotency keys for payment, refund, and provider webhook processing.
8. Store money using precise decimal types rather than floating-point types.
9. Keep payment credentials, provider secrets, and authentication secrets outside application database records.
10. Maintain audit records for important booking, financial, ownership, and administrative actions.
11. Use controlled database migrations through Prisma.
12. Define retention, deletion, privacy, and legal requirements before production.

## 2. Database Technology

| Component | Technology |
|---|---|
| Primary database | PostgreSQL 16+ |
| ORM | Prisma |
| Database schema | Relational |
| Primary identifiers | UUID |
| Monetary values | DECIMAL / Prisma Decimal |
| Date and time | DATE and TIMESTAMPTZ |
| Schema migrations | Prisma Migrate |
| Cache and background processing | Redis and BullMQ |
| File and document storage | Cloudinary or approved storage provider |

PostgreSQL is the source of truth for users, properties, room inventory, bookings, payments, refunds, commissions, and financial records.

Redis may support caching, temporary coordination, and background jobs, but it must not replace PostgreSQL as the authoritative source for booking or payment state.

## 3. Core Relational Tables

The following tables define the initial logical data model. Exact columns and optional fields will be finalized during implementation.

| Table | Purpose |
|---|---|
| users | Guest, owner, and administrator account references |
| owner_profiles | Owner business details and verification status |
| owner_verification_documents | References and metadata for owner verification documents |
| properties | Property listings and ownership |
| property_verifications | Property verification and approval history |
| property_images | Property image references and display order |
| amenities | Reusable property and room amenities |
| property_amenities | Property-to-amenity relationship |
| room_types | Sellable room categories |
| room_type_amenities | Room-to-amenity relationship |
| rate_plans | Pricing, meal plan, and cancellation policy configuration |
| inventory_days | Daily inventory for each room type |
| bookings | Reservation records and booking-time snapshots |
| booking_items | Room and rate details within a booking |
| booking_events | Booking lifecycle audit history |
| payments | Payment provider transactions |
| refunds | Refund lifecycle records |
| payment_webhook_events | Provider webhook processing and idempotency |
| commission_rules | Configurable marketplace commission rules |
| reviews | Eligible guest feedback |
| coupons | Discount rules and validity |
| coupon_redemptions | Coupon usage records |
| wishlists | User wishlist records |
| wishlist_items | Saved property entries |
| notifications | Notification delivery records |
| support_tickets | Guest and owner support cases |
| support_messages | Messages associated with support tickets |
| payouts | Owner settlement records |
| payout_items | Booking-level allocations included in owner payouts |
| payout_adjustments | Corrections and settlement adjustments |
| audit_events | Sensitive administrative and financial activity |

These are logical entities. Some may be combined or divided during implementation if doing so preserves the required business rules and data integrity.

## 4. Entity Relationships

The principal relationships are:

- One user may have one owner profile.
- One owner may own multiple properties.
- One property may have multiple verification records, images, room types, and amenities.
- One room type may have multiple rate plans and daily inventory records.
- One guest may create multiple bookings.
- One booking may contain one or more booking items, subject to the supported multi-room booking design.
- One booking may have payment records, booking events, and refund records.
- One payment may have multiple refund records if partial refunds are supported by the finalized refund policy.
- One booking may have one eligible review, subject to the review policy.
- One user may maintain multiple wishlist entries.
- One owner may receive multiple payout records.
- One payout may contain multiple payout items, each allocating an eligible booking amount to the settlement.
- One payout may contain multiple payout adjustments, each linked to the affected owner and an audit event.
- One booking may be referenced by payout items according to the finalized eligibility and partial-settlement rules.
- One support ticket may contain multiple support messages.

Use explicit foreign keys for relationships. Define delete behavior carefully so historical booking and financial records are not accidentally deleted when a user, property, or other related record is deactivated.

## 5. Important Table Requirements

### 5.1 Users

Purpose: Maintain application account references and user profile information.

Important fields:

- `id` — UUID primary key
- `name`
- `category`
- `email`
- `normalizedEmail`
- `phone`
- `normalizedPhone`
- `status`
- `createdAt`
- `updatedAt`

Requirements:

- Email and phone uniqueness must be enforced according to the account verification and registration rules.
- Optional contact fields must have appropriate nullable uniqueness behavior.
- Account roles and permissions must be managed through the approved authentication and authorization design.
- Password hashes, session credentials, and authentication secrets must not be independently implemented or stored unless explicitly required by the selected managed authentication provider's documented integration.
- Deactivated accounts must not automatically erase financial or booking history.

### 5.2 Owner Profiles

Purpose: Store the business and verification information of property owners.

Important fields:

- `id`
- `userId`
- `legalName`
- `businessName`
- `verificationStatus`
- `payoutReadinessStatus`
- `createdAt`
- `updatedAt`

Requirements:

- Link each owner profile to its user.
- Define verification states such as `PENDING`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, and `SUSPENDED`.
- Maintain payout readiness separately from identity verification.
- Only verified and approved owners may publish properties.
- Only eligible owners may receive payouts.
- Changes to verification status must be auditable.

### 5.3 Owner Verification Documents

This describes a future Phase 2 document workflow, not a Phase 1 capability. The current `OwnerVerification.documentReference` field alone does not enable upload, review, or retention behavior. Phase 1 owner verification is an administrative application review without government-document collection. Any applicable KYC workflow remains a production gate until requirements and handling controls are approved.

Purpose: Store metadata and secure references for owner verification documents.

Important fields:

- `id`
- `ownerProfileId`
- `documentType`
- `storageReference`
- `verificationStatus`
- `uploadedAt`
- `reviewedAt`

Requirements:

- Store files in approved secure storage, not as unrestricted database blobs.
- Restrict access to authorized verification personnel.
- Do not expose document storage references publicly.
- Redact document identifiers and sensitive information from logs.
- Define document retention and deletion policies before production.

### 5.4 Properties

Purpose: Store accommodation listings.

Important fields:

- `id`
- `ownerId`
- `name`
- `description`
- `address`
- `city`
- `state`
- `postalCode`
- `countryCode`
- `latitude`
- `longitude`
- `timezone`
- `status`
- `confirmationMode`
- `createdAt`
- `updatedAt`

Requirements:

- Every property must reference its owning user or owner profile according to the finalized ownership model.
- Property publication must require owner approval and any required property verification.
- `confirmationMode` must support `INSTANT` and `OWNER_APPROVAL`.
- Changes to confirmation mode must not modify existing booking snapshots.
- Location data must support the planned property search functionality.
- The property timezone must be available for interpreting check-in, check-out, and booking deadlines.
- `category` accepts exactly `HOTEL`, `RESORT`, `HOMESTAY`, `GUEST_HOUSE`, `HOSTEL`, `APARTMENT`, or `VILLA`. The forward migration leaves legacy rows null instead of inventing categories.

### 5.5 Room Types

Purpose: Define sellable room categories within a property.

Important fields:

- `id`
- `propertyId`
- `name`
- `description`
- `capacity`
- `bedType`
- `totalUnits`
- `status`
- `createdAt`
- `updatedAt`

Requirements:

- Every room type belongs to one property.
- Capacity and room configuration must be validated.
- Inventory must be tracked by room type and calendar date.
- The finalized allocation model must clarify whether individual room assignment is needed or room-type quantities are sufficient.

### 5.6 Rate Plans

Purpose: Define the pricing and booking policies available for room types.

Important fields:

- `id`
- `roomTypeId`
- `name`
- `mealPlan`
- `currency`
- `basePrice`
- `cancellationPolicy`
- `status`
- `createdAt`
- `updatedAt`

Requirements:

- A room type may have multiple rate plans.
- Rate plans must define applicable pricing and cancellation conditions.
- Booking records must preserve the applicable rate plan details and cancellation policy at booking time.
- Price changes must not rewrite historical booking amounts.

### 5.7 Inventory Days

Purpose: Track availability for each room type for each calendar night.

Important fields:

- `id`
- `roomTypeId`
- `date`
- `totalUnits`
- `reservedUnits`
- `heldUnits`
- `version`
- `updatedAt`

Recommended database constraint:

`UNIQUE (room_type_id, date)`

Availability is calculated as:

`availableUnits = totalUnits - reservedUnits - heldUnits`

Requirements:

- One inventory record represents one room type for one calendar night.
- Inventory date semantics must use the property's applicable local calendar date.
- A reservation spanning multiple nights must validate every required night.
- All inventory changes for a booking must succeed together or be rolled back.
- Conditional updates, row-level locking, or another verified concurrency-control strategy must prevent overselling.
- Inventory counters must never become negative.
- The system must define how temporary holds expire and how abandoned holds release inventory.
- Inventory must not be permanently reduced merely because a browser payment redirect occurs.

The exact allocation and hold-release policy must be finalized before implementation.

## 6. Booking Data Model

### 6.1 Bookings

Purpose: Store the primary reservation and preserve the commercial agreement made at booking time.

Important fields:

- `id`
- `publicBookingReference`
- `guestId`
- `propertyId`
- `checkInDate`
- `checkOutDate`
- `propertyTimezoneSnapshot`
- `numberOfRooms`
- `numberOfGuests`
- `confirmationModeSnapshot`
- `bookingStatus`
- `currency`
- `subtotal`
- `taxAmount`
- `feeAmount`
- `discountAmount`
- `grandTotal`
- `commissionRateSnapshot`
- `commissionBasisSnapshot`
- `commissionAmountSnapshot`
- `commissionCurrencySnapshot`
- `commissionRuleVersionSnapshot`
- `createdAt`
- `updatedAt`
- `confirmedAt`
- `cancelledAt`
- `approvalDeadline` (current schema)
- `paymentDeadline` (current schema)

Requirements:

- The public booking reference must be unique.
- Check-out must be later than check-in.
- Booking amounts must use precise decimal storage.
- Currency must be stored explicitly.
- All applicable prices, taxes, fees, discounts, and commission terms must be preserved.
- The confirmation mode used for the booking must be snapshotted.
- The property, room, and policy details required for historical records must be snapshotted.
- Changes to property information, rate plans, or commission rules must not rewrite existing booking agreements.
- Booking state transitions must be validated by backend business logic.

### 6.2 Booking Items

Purpose: Preserve the individual room and rate details associated with a booking.

Important fields:

- `id`
- `bookingId`
- `roomTypeId`
- `ratePlanId`
- `quantity`
- `guestCount`
- `nightlyPriceBreakdown`
- `roomTypeSnapshot`
- `ratePlanSnapshot`
- `createdAt`

Requirements:

- Support the finalized multi-room booking structure.
- Preserve room and rate details at the time of booking.
- Preserve the nightly price breakdown needed to explain the final amount.
- Do not rely exclusively on current property or rate-plan records to reconstruct historical bookings.

### 6.3 Booking Events

Purpose: Maintain an auditable record of booking lifecycle transitions.

Important fields:

- `id`
- `bookingId`
- `fromState`
- `toState`
- `actorId`
- `actorType`
- `reason`
- `metadata`
- `createdAt`

Record events including:

- Booking creation
- Inventory hold
- Payment verification
- Instant confirmation
- Owner approval
- Owner rejection
- Approval deadline expiry
- Inventory revalidation failure
- Cancellation
- Refund initiation and completion

Requirements:

- Events must be append-oriented.
- Important transitions must record the responsible actor or system process.
- Historical events must not be silently overwritten.
- Metadata must not contain payment secrets or unnecessary personal information.

## 7. Payment and Refund Data Model

### 7.1 Payments

Purpose: Track payment transactions with the configured provider.

Important fields:

- `id`
- `bookingId`
- `provider`
- `providerOrderId`
- `providerPaymentId`
- `amount`
- `currency`
- `paymentStatus`
- `idempotencyKey`
- `createdAt`
- `updatedAt`
- `verifiedAt`

Requirements:

- A booking may have multiple payment attempts where supported.
- Provider identifiers must be stored with appropriate unique constraints.
- Payment amount and currency must be validated against the booking.
- Payment status must be maintained separately from booking status.
- A frontend callback or browser redirect must never independently confirm a booking.
- Payment verification must happen server-side using trusted provider data.
- Payment processing must be idempotent.
- Do not store card numbers, CVV, banking credentials, or provider secrets in these records.

### 7.2 Refunds

Purpose: Track refund requests and provider refund outcomes.

Important fields:

- `id`
- `paymentId`
- `providerRefundId`
- `amount`
- `currency`
- `refundStatus`
- `reason`
- `requestedById`
- `idempotencyKey`
- `idempotencyHash`
- `createdAt`
- `updatedAt`

The implemented Prisma record also relates to one Booking and one Payment. `idempotencyKey` is unique when present, and the request hash prevents replaying a key with a different amount/reason. Provider receipt uses the persisted refund UUID; `providerRefundId` is unique when present.

Requirements:

- Refund states must be explicit.
- Provider refund identifiers must be unique where present.
- Refund processing must be idempotent.
- Partial and multiple refunds must follow the finalized refund policy.
- Refund amounts must be validated against the verified captured amount and all pending plus completed refunds.
- Refund events must be auditable.
- A refund request must not be treated as a completed refund until provider confirmation is verified.
- Reserve the refundable balance under a Payment row lock and serializable transaction before making the provider request.
- A provider timeout leaves the refund submitted and its amount reserved for same-key retry/reconciliation.
- Do not transition Booking status solely because a refund was requested or processed.

### 7.3 Payment Webhook Events

Purpose: Maintain provider event processing records.

Important fields:

- `id`
- `provider`
- `providerEventId`
- `eventType`
- `processingStatus`
- `receivedAt`
- `processedAt`
- `failureReason`

Requirements:

- Use a unique constraint on the provider and provider event identifier.
- Verify webhook authenticity before processing.
- Store processing outcomes so duplicate deliveries cannot cause duplicate financial actions.
- Retry transient failures safely.
- Keep webhook payload retention and sensitive-data handling controlled.

## 8. Commission and Owner Settlement Model

### 8.1 Commission Rules

Purpose: Store configurable marketplace commission terms.

Important fields:

- `id`
- `name`
- `rate`
- `calculationBasis`
- `currency`
- `version`
- `status`
- `effectiveFrom`
- `effectiveUntil`
- `createdBy`
- `createdAt`

Requirements:

- Only authorized administrators may create or modify commission rules.
- Commission calculation basis must be explicitly defined.
- Rule changes must be versioned or otherwise historically traceable.
- Existing bookings must retain their original commission snapshots.
- No owner subscription revenue is included in the initial model.

### 8.2 Payouts

Purpose: Record owner settlement amounts, their financial composition, and the payout processing lifecycle.

Important fields:

- `id` — UUID primary key
- `ownerId` — Reference to the eligible owner
- `periodStart`
- `periodEnd`
- `currency`
- `grossAmount` — Eligible booking amount before commission and adjustments
- `commissionAmount` — Commission deducted according to recorded booking commission data
- `adjustmentAmount` — Net value of approved payout adjustments
- `netAmount` — Final settlement amount
- `payoutStatus` — Current payout lifecycle status
- `idempotencyKey` — Identifier used to prevent duplicate payout execution
- `providerReference` — External payout reference, where applicable
- `failureReason` — Safe description of a processing failure, where applicable
- `createdBy` — Actor or process that created the payout
- `approvedBy` — Authorized approver, where approval is required
- `initiatedAt`
- `completedAt`
- `createdAt`
- `updatedAt`

Requirements:

- Only payout-eligible owners may receive settlements.
- Settlement calculations must use recorded booking and commission data.
- Each payout must have a traceable settlement period and currency.
- The calculation of gross, commission, adjustments, and net amounts must be consistent and auditable.
- Payout lifecycle states and permitted transitions must be explicitly defined before implementation.
- Record payout creation, approval, processing, completion, failure, and cancellation events where applicable.
- Restrict payout approval and execution to authorized finance workflows.
- Use idempotency and concurrency controls to prevent duplicate payout execution.
- Failed processing must support controlled recovery without duplicating financial transfers.
- Completed payout records must not be silently modified or executed again.
- Store external provider references where an external payout provider is used.
- Reconcile payout outcomes against provider records where applicable.
- Link payout adjustments to their corresponding payout records.
- Maintain an auditable relationship between payouts and the eligible bookings included in each settlement.
- Payout creation and financial allocation must be transaction-safe.
- India-specific payout, tax, KYC, and regulatory requirements must be validated before production.

The exact payout lifecycle, settlement timing, approval thresholds, provider integration, and financial calculation policies remain open business decisions.

### 8.3 Payout Adjustments

Purpose: Maintain an auditable record of corrections applied to owner payout and settlement amounts.

Important fields:

- `id` — UUID primary key
- `payoutId` — Reference to the associated payout
- `ownerId` — Reference to the affected owner
- `adjustmentType` — Classification of the adjustment
- `amount` — Adjustment amount
- `currency` — Currency code
- `reason` — Explanation for the adjustment
- `adjustmentStatus` — Processing or approval status, as defined by the finance workflow
- `createdBy` — Actor who initiated the adjustment
- `approvedBy` — Authorized approver, where approval is required
- `auditEventId` — Reference to the corresponding audit event
- `createdAt`
- `updatedAt`

Requirements:

- Every adjustment must reference the affected owner and its associated payout.
- Adjustment amounts must use precise decimal storage and an explicit currency.
- Each adjustment must have a documented reason and authorized actor.
- Approval requirements must follow the approved finance authorization policy.
- Adjustments must not silently overwrite completed payout or booking records.
- Preserve adjustment history using append-oriented records and compensating entries.
- Validate that adjustments use the same currency as the associated payout unless an explicitly approved conversion process exists.

- Record creation, approval, rejection, and application events in the audit history.
- Prevent duplicate financial effects through transaction-safe and idempotent processing.
- Define the permitted adjustment types and lifecycle transitions before implementation.
- Apply appropriate foreign-key constraints and indexes for payout, owner, and audit-event references.

The exact adjustment categories, approval thresholds, tax treatment, and settlement rules remain open business decisions.

### 8.4 Payout Items

Purpose: Record the individual booking-level financial allocations included in an owner payout.

Important fields:

- `id` — UUID primary key
- `payoutId` — Reference to the associated payout
- `bookingId` — Reference to the eligible booking
- `ownerId` — Reference to the property owner receiving the settlement
- `currency` — Currency code
- `grossAmount` — Eligible booking amount included in the settlement
- `commissionAmount` — Commission deducted using the booking's stored commission snapshot
- `adjustmentAmount` — Applicable booking-level adjustment, where supported
- `netAmount` — Net amount allocated to the owner
- `createdAt`

Requirements:

- Every payout item must reference an existing payout and booking.
- The booking owner must match the owner associated with the payout.
- The allocation currency must match the payout currency unless an explicitly approved conversion process exists.
- Commission amounts must use the applicable historical booking commission data.
- Allocation amounts must use precise decimal storage.
- Prevent the same eligible booking amount from being settled more than once.
- Enforce transaction-safe allocation and concurrency controls when creating payout items.
- Preserve payout-item records as auditable financial history.
- Define whether partial booking settlement is supported before finalizing allocation constraints.
- Define how refunds, cancellations, and post-settlement adjustments affect payout allocations.
- Apply appropriate foreign-key constraints and indexes for payout, booking, and owner references.

The exact booking eligibility rules, allocation timing, partial settlement policy, and financial treatment of refunds remain open business decisions.
## 9. Other Marketplace Tables

### Reviews

- Reference the eligible booking, guest, and property.
- Enforce the finalized review eligibility rules.
- Store rating, text, moderation status, and timestamps.
- Prevent duplicate reviews for the same booking where the policy permits one review per booking.

### Coupons and Coupon Redemptions

- Store code, discount type, discount value, validity period, usage limits, and status.
- Record each successful redemption against its booking and user.
- Apply eligibility and usage-limit checks transactionally.
- Preserve the applied discount in the booking snapshot.

### Wishlists and Wishlist Items

- Store a wishlist associated with a user.
- Store saved properties as relational entries.
- Enforce uniqueness for the same user and property combination.
- Removing a wishlist entry must not affect the property or booking records.

### Notifications

- Store recipient, channel, template, delivery status, provider reference, and timestamps.
- Support retry tracking for failed delivery.
- Avoid storing unnecessary sensitive message content.
- Notification delivery must not independently change booking or payment state.

### Support Tickets and Support Messages

- Link tickets to their creator and, where applicable, a booking.
- Track category, status, priority, assigned support user, and timestamps.
- Store messages as separate related records.
- Restrict access according to support roles and privacy requirements.

### Audit Events

- Record sensitive administrative, owner verification, financial, and access-control actions.
- Include actor, action, resource type, resource identifier, timestamp, and appropriate before/after summaries.
- Restrict modification and deletion.
- Redact secrets and unnecessary personal information.

## 10. Data Types and Constraints

Recommended PostgreSQL data types:

| Data | PostgreSQL type |
|---|---|
| Primary IDs | UUID |
| Foreign keys | UUID |
| Names and descriptions | TEXT / VARCHAR |
| Currency code | VARCHAR(3) |
| Money | NUMERIC / DECIMAL |
| Calendar booking dates | DATE |
| Event timestamps | TIMESTAMPTZ |
| Latitude and longitude | Appropriate numeric types |
| Status values | PostgreSQL enum or validated text |
| Structured snapshots and metadata | JSONB |
| Version counters | INTEGER / BIGINT |

Requirements:

- Use `NUMERIC` or Prisma Decimal for money. Do not use floating-point types for financial calculations.
- Store currency explicitly alongside monetary values.
- Define precision and scale consistently for financial fields.
- Use `TIMESTAMPTZ` for event timestamps.
- Use `DATE` for property-local check-in, check-out, and inventory dates.
- Use JSONB only for genuinely flexible structures such as historical snapshots and metadata; core relationships must remain relational.
- Apply `NOT NULL`, `CHECK`, `UNIQUE`, and foreign-key constraints where appropriate.
- Define valid enum values and state transitions in the application and database design.
- Define explicit deletion behavior for each important foreign-key relationship.

## 11. Index Recommendations

Indexes must reflect actual query patterns and be validated through query plans.

| Table | Recommended index |
|---|---|
| users | Unique normalized email; unique normalized phone where applicable |
| owner_profiles | Unique user ID |
| properties | Owner ID; status; city/state; location search |
| room_types | Property ID |
| rate_plans | Room type ID and status |
| inventory_days | Unique room type ID + date |
| bookings | Unique public booking reference |
| bookings | Guest ID + created timestamp |
| bookings | Property ID + check-in/check-out dates |
| bookings | Booking status + created timestamp |
| booking_items | Booking ID |
| booking_events | Booking ID + created timestamp |
| payments | Provider + provider payment ID |
| payments | Provider + provider order ID |
| refunds | Payment ID; provider refund ID |
| payment_webhook_events | Unique provider + provider event ID |
| commission_rules | Status + effective dates |
| reviews | Property ID + moderation status + created timestamp |
| coupon_redemptions | Coupon ID + user ID |
| wishlist_items | Unique wishlist ID + property ID |
| notifications | User ID + delivery status + created timestamp |
| support_tickets | Creator ID + status |
| payouts | Owner ID + payout status + period |
| payout_items | Payout ID; booking ID; owner ID |
| payout_adjustments | Payout ID + creation timestamp; owner ID |
| audit_events | Resource type + resource ID + created timestamp |

For location-based property discovery, use an appropriate PostgreSQL geospatial solution if required by the final search design. Do not introduce an additional database solely for geospatial search without an approved architectural decision.

## 12. Transaction and Concurrency Requirements

The following operations require transactional or equivalent consistency guarantees:

1. Creating a booking and reserving inventory across all required nights.
2. Confirming a booking after verified payment and inventory validation.
3. Owner approval and final inventory revalidation.
4. Releasing inventory after rejection, timeout, or eligible cancellation.
5. Recording payment and booking transitions.
6. Recording refund outcomes and related financial events.
7. Applying coupon usage limits.
8. Creating payout and adjustment records.

### Inventory concurrency

- Use PostgreSQL transactions with suitable row-level locking or conditional updates.
- Prevent two concurrent bookings from allocating the same unavailable room units.
- Validate all required inventory dates before committing.
- Roll back all inventory changes if any night fails validation.
- Use idempotency and retry-safe transaction design.
- Select and test the appropriate transaction isolation and locking strategy during implementation.

### Payment consistency

- Verify payment server-side.
- Use idempotent provider event handling.
- Keep payment and booking state machines separate.
- Record durable state transitions and audit events.
- Use background jobs for retryable external operations where appropriate.
- Do not assume that a database transaction can atomically include an external payment-provider operation; use explicit recovery and reconciliation workflows.

## 13. Booking and Payment State Storage

Booking and payment statuses must be separate.

Illustrative booking states include:

- `PENDING_PAYMENT`
- `PENDING_OWNER_APPROVAL`
- `CONFIRMED`
- `REJECTED`
- `EXPIRED`
- `CANCELLED`
- `COMPLETED`

Illustrative payment states include:

- `CREATED`
- `PENDING`
- `AUTHORIZED`
- `CAPTURED`
- `FAILED`
- `PARTIALLY_REFUNDED`
- `REFUNDED`

These are illustrative state names, not a substitute for the authoritative booking and payment workflow. Final transitions and additional states must follow `docs/08-Booking-Payment-Workflow.md`.

### Confirmation-mode enforcement

**Instant confirmation:**

- Verify payment server-side.
- Revalidate inventory.
- Confirm the booking only when all required checks succeed.
- Record the corresponding booking and payment events.

**Owner approval:**

- Keep the booking in `PENDING_OWNER_APPROVAL` until an authorized owner approves or rejects it; do not create a payment order or collect payment while awaiting the owner.
- Hold inventory until the exact two-hour approval deadline; owner actions at or after the deadline fail.
- On approval, transactionally require the active hold, extend it for 15 minutes, and create the payment record. The Razorpay order is created on the guest's payment action.
- Record rejection, approval timeout, and payment timeout as explicit audited outcomes and release inventory exactly once. Payment timeout sets the payment and booking to `EXPIRED` unless a provider authorization/capture requires review.
- Confirm only after server-verified captured payment and inventory validation. Repeated/out-of-order provider events cannot revive an expired hold.

The database must preserve the confirmation mode used at booking creation, regardless of later property-setting changes.

## 14. Privacy, Security, and Retention

- Apply least-privilege database access.
- Use secure environment-based database credentials and managed secrets.
- Restrict access to owner verification documents and sensitive financial information.
- Avoid logging passwords, tokens, provider secrets, document identifiers, and unnecessary personal information.
- Use encryption in transit and appropriate encryption at rest.
- Define account deactivation and deletion behavior.
- Retain financial and booking records according to applicable Indian legal and business requirements.
- Use soft deletion only where justified by retention and operational requirements.
- Keep financial records and audit events append-oriented.
- Correct financial history through compensating entries rather than silent edits.
- Define backup, recovery, and database access auditing procedures before production.

## 15. Prisma Schema and Migration Requirements

- Define the relational schema using Prisma models and explicit relations.
- Use Prisma migrations to version database changes.
- Review generated migrations before applying them.
- Apply migrations in a controlled development, testing, staging, and production process.
- Avoid modifying production schema manually without a documented migration.
- Use seed scripts only for safe development and test data.
- Validate foreign keys, unique constraints, indexes, and data migrations.
- Test migration rollback or recovery procedures where practical.
- Keep the Prisma schema aligned with the approved architecture and application domain modules.

## 16. Open Database Decisions

The following decisions must be finalized before the corresponding production implementation:

1. Room allocation semantics: individual room assignment versus room-type quantity.
2. Property timezone handling and booking deadline interpretation.
3. Multi-room booking and mixed-rate-plan behavior.
4. Cancellation, partial refund, and full refund rules.
5. Commission calculation basis, percentage, taxes, and settlement timing.
6. GST, invoice, owner KYC, payout, and applicable marketplace obligations in India.
7. Financial record and verification-document retention periods.
8. Search and reporting query requirements.
9. Final review eligibility and coupon usage policies.

Do not invent or hard-code these business decisions in the schema before they are approved.

## 17. Acceptance Criteria

The database design is ready for implementation when:

- PostgreSQL and Prisma are used consistently with the approved technology stack.
- All core marketplace entities and relationships are represented.
- Foreign keys and unique constraints protect relational integrity.
- Inventory supports safe multi-night booking transactions.
- Booking and payment states remain separate.
- Both instant and owner-approval confirmation modes are supported.
- Booking-time price, policy, confirmation-mode, and commission snapshots are preserved.
- Payment, refund, and webhook operations are idempotent.
- Owner verification and payout eligibility are represented independently.
- Financial records and audit events are traceable.
- Privacy, access control, retention, backup, and recovery requirements are documented.
- Open business decisions are clearly identified rather than silently assumed.

**Final design rule:** PostgreSQL is the authoritative source of truth for ADIVKA's marketplace, booking, inventory, payment, and financial data. Prisma manages application data access and migrations. No change to the database design may weaken the confirmed booking, payment, commission, ownership, or audit requirements.
