# ADIVKA Architecture

## 1. Architecture principles

- Use a **modular monolith**: one NestJS API deployment with explicit business modules; a separately run BullMQ worker shares the same codebase.
- Follow the authoritative stack in `design/technology.md`: TypeScript, Next.js + React, Tailwind CSS + shadcn/ui, NestJS REST API, PostgreSQL, Prisma, Redis, BullMQ, Cloudinary and Razorpay.
- PostgreSQL is the source of truth for users, properties, inventory, bookings, payments, commissions and financial records.
- Redis is an optimization and coordination layer, never the final authority for booking availability or payment status.
- Booking, payment and refund have separate state machines.
- All sensitive operations enforce authentication, role authorization and resource-level authorization on the server.
- Preserve the approved business decisions in `docs/00-Confirmed-Business-Decisions.md`; technical design must implement those decisions, not redefine them.
- Keep MVP infrastructure managed and observable; scale from measurements. Do not introduce microservices or Kubernetes at the start.

## 2. High-level component diagram

```mermaid
flowchart TD
  Actor[Guest / Owner / Admin] --> Edge[Cloudflare DNS + CDN + edge protection]
  Edge --> Web[Next.js Web App]
  Web --> API[NestJS REST API]

  API --> Auth[Managed Authentication / Sessions + RBAC]
  API --> DB[(PostgreSQL via Prisma)]
  API --> Redis[(Redis)]
  API --> Media[Cloudinary]
  API --> Gateway[Razorpay]

  Redis --> Queue[BullMQ queues]
  Queue --> Worker[Background worker]
  Worker --> DB
  Worker --> Email[Transactional email provider]
  Gateway --> Hook[Payment webhook endpoint]
  Hook --> API
  API --> Observability[Structured logs + Sentry]
  Worker --> Observability
```

## 3. Component responsibilities

| Component | Responsibilities |
|---|---|
| Next.js Web App | Public property pages, search UI, guest booking journey, owner dashboard and admin interface; no direct database access or secret keys |
| Tailwind CSS + shadcn/ui | Consistent responsive UI components and styling |
| NestJS API | Business rules, request validation, authentication integration, authorization, transaction boundaries and REST responses |
| OpenAPI / Swagger | Documented and versioned API contract |
| Zod + NestJS validation pipes | Shared client/server schemas where appropriate and mandatory validation at API boundaries |
| Authentication / RBAC | Managed identity/session lifecycle, role checks and ownership checks; avoid custom authentication primitives for MVP |
| Property module | Property profile, room types, amenities, listing status and owner editing |
| Verification module | Owner/property verification evidence, status, checker and checked-at timestamp; only verified/approved owners may publish |
| Availability module | Date-based inventory and price lookup; authoritative checks occur in PostgreSQL transactions |
| Booking module | Booking lifecycle, temporary inventory holds, instant confirmation, owner approval, cancellation and completion |
| Payment module | Razorpay order creation, signed webhook processing, payment state, refund records and reconciliation |
| Commission module | Configurable commission rules and immutable booking-time snapshots of rule, version, rate, basis, amount and currency |
| Reviews module | Reviews allowed only for eligible completed stays; moderation controls |
| Wishlist module | Guest saved properties and list management |
| Notifications module | Notification records, delivery preferences and queued delivery |
| Support module | Support tickets, status, assignment and authorized access |
| Owner module | Property management, booking actions, operational dashboard and revenue summaries |
| Admin module | Property review, user/property actions, commission configuration, financial reporting, support/dispute tools and audit trail |
| Redis + BullMQ | Distributed rate limiting, short-lived cache, delayed jobs and retryable background work |
| Worker | Hold expiry, owner approval deadline processing, notification delivery, reminders, payment/refund reconciliation, authorized payout execution, payout provider reconciliation and other asynchronous tasks |
| Cloudinary | Image upload, transformations and image delivery |
| Observability | Structured logs, request IDs, Sentry error reporting, health checks and operational alerts |

## 4. Data flow

### Property discovery

1. Browser requests a public search result or property page from the Next.js app.
2. Web app calls the NestJS API with location, dates, guest count and filters.
3. API validates the query and applies rate limits.
4. API queries PostgreSQL with pagination and indexed filters.
5. Cached public data may be used where safe; current inventory and price are rechecked before booking.
6. API returns a stable response shape and pagination metadata.

### Booking and payment

The following sequence applies to both booking modes unless a step is explicitly conditional.

1. Guest selects a property, room type, stay dates and guest count, then submits a booking request.
2. API authenticates the guest, validates dates and guest limits, calculates the authoritative price, checks the property's booking mode and verifies availability using PostgreSQL.
3. API creates an expiring inventory hold in a database transaction. The hold prevents competing requests from consuming the same inventory during the configured payment/approval workflow.
4. API creates a Razorpay order server-side and stores the order reference, amount and currency. The browser must never decide the payable amount.
5. Guest completes payment using Razorpay's secure checkout flow.
6. API verifies payment using a valid Razorpay signature and/or verified webhook event. Webhook processing is idempotent. A browser redirect or client-side success callback is never proof of payment.
7. After verified payment, the booking follows the property's configured confirmation mode:
   - **Instant confirmation:** API revalidates inventory and the applicable booking conditions in a PostgreSQL transaction. If all conditions pass, booking becomes `CONFIRMED`.
   - **Owner approval:** booking becomes `PENDING_OWNER_APPROVAL` and remains in that state until an authorized owner approves or rejects it within the configured deadline. Payment verification alone must not confirm the booking.
8. When the owner approves, API revalidates inventory and booking conditions transactionally. If they still pass, booking becomes `CONFIRMED`. If they fail, the booking enters the defined inventory-conflict/compensation path.
9. If the owner rejects, the approval deadline expires, or inventory can no longer be confirmed, the booking enters the appropriate terminal or exception state and the configured refund/void/reconciliation workflow is initiated.
10. Worker sends booking and payment notifications and schedules reminders. Notification failure does not undo a valid booking.
11. Expiry and reconciliation jobs release eligible expired holds and identify payment/booking mismatches.

**Payment authorization/capture decision:** The exact Razorpay authorization, capture, void and refund sequence for owner-approval bookings must be validated against Razorpay's supported product capabilities, account configuration and applicable Indian legal/payment requirements before production. Do not assume that an authorization can remain valid for the entire owner-approval period. The implementation must document the approved provider flow and its deadlines before enabling owner-approval payments in production.

Never trust a client-side payment-success callback as proof of payment. Do not store card number or CVV.

### Owner approval deadline

- The approval deadline is configurable according to the approved business policy.
- Store the deadline as a timestamp and process expiry through a delayed/retryable BullMQ job.
- The API must recheck the current booking state and deadline in PostgreSQL before acting; a delayed job must not overwrite a booking that the owner already approved or rejected.
- Every approval, rejection, timeout and compensation action must create an audit event.
- Duplicate requests and retried jobs must be idempotent.

### Commission calculation

1. Admin configures a commission rule with a rate, calculation basis, effective period and version.
2. At booking creation/price finalization, the API determines the applicable rule and calculates the commission using integer minor units.
3. Persist a snapshot of the applied rule/version, rate, calculation basis, commission amount and currency against the booking or an immutable related record.
4. Later commission-rule changes must not rewrite historical booking snapshots.
5. Financial reports and settlement calculations use the booking-time snapshot, with adjustments represented as explicit financial records rather than edits to historical values.

## 5. API design

Use versioned REST endpoints under `/api/v1`. Use JSON, consistent error envelopes, pagination and OpenAPI documentation. Validate every request boundary using NestJS validation pipes and the shared validation approach defined in `design/technology.md`.

| Domain | Example endpoints |
|---|---|
| Auth / profile | `GET /api/v1/me` and provider-compatible session endpoints |
| Properties | `GET /api/v1/properties`, `GET /api/v1/properties/:id`, `POST /api/v1/owner/properties`, `PATCH /api/v1/owner/properties/:id` |
| Availability | `GET /api/v1/properties/:id/availability` |
| Bookings | `POST /api/v1/bookings`, `GET /api/v1/bookings/:id`, `POST /api/v1/bookings/:id/cancel`, owner approval/decline endpoints |
| Payments | `POST /api/v1/bookings/:id/payment-order`, `POST /api/v1/payments/webhook` |
| Refunds | Authorized refund request/status endpoints and provider webhook/reconciliation handling |
| Wishlist | Guest wishlist create/list/remove endpoints |
| Reviews | `POST /api/v1/bookings/:id/review`, `GET /api/v1/properties/:id/reviews` |
| Support | Guest/owner support-ticket endpoints and authorized admin support endpoints |
| Owner | Owner dashboard, booking queue and revenue summary endpoints |
| Admin | Pending property review, verification, commission-rule management, financial reports and audit endpoints |

API rules:

- Use `401` for unauthenticated, `403` for forbidden, `404` where resource visibility requires it, `409` for inventory/state conflicts, `422` for validation failures and `429` for rate limits.
- Use idempotency keys for booking/payment creation and other operations where retries could duplicate an operation.
- Do not expose internal stack traces or sensitive gateway payloads.
- Enforce object-level authorization for every owner/guest resource.
- Generate and maintain the OpenAPI contract; do not let frontend assumptions replace the API contract.
- Keep API secrets and provider credentials on the server only.

## 6. Core data models

The following is a logical model inventory, not a finalized Prisma schema. Exact columns, relations, indexes and constraints are to be designed during database implementation.

| Model | Key fields / relationships |
|---|---|
| User | `id`, verified contact, role, authentication/session provider reference, created/updated timestamps |
| OwnerProfile | `userId`, owner verification state, contact/business details as required |
| Property | `ownerId`, name, description, address/location, status, policies, booking mode, timestamps |
| PropertyVerification | `propertyId`, checks/evidence references, status, verifiedBy, verifiedAt, expiry/recheck date |
| RoomType | `propertyId`, name, capacity, inventory strategy, base price, amenities |
| InventoryDay / Availability | `roomTypeId`, date, units available, price; or individual unit/date ranges if selected |
| RatePlan | Property/room pricing rules, restrictions, effective dates and currency |
| Booking | `guestId`, `propertyId`, `roomTypeId`, check-in/out, guest count, booking mode, status, hold expiry, approval deadline, price snapshot |
| BookingCommissionSnapshot | Booking reference, commission rule ID/version, rate, calculation basis, commission amount and currency; immutable after booking pricing is finalized |
| Payment | `bookingId`, gateway, order/payment references, amount, currency, status, idempotency reference |
| Refund | `paymentId`, amount, reason, gateway refund reference, status |
| CommissionRule | Configurable rate, calculation basis, effective period, version, status and audit metadata |
| Payout | Owner/payee reference, booking/financial references, amount, currency, status and provider reference as applicable |
| Review | `bookingId`, `guestId`, `propertyId`, rating, text, moderation state |
| Wishlist / WishlistItem | Guest reference and saved property references |
| Coupon | Code, eligibility, discount rules, validity and usage constraints |
| Notification | Recipient, event/type, channel, delivery state and provider reference |
| SupportTicket | Creator, related booking/property where applicable, status, assignment and messages |
| AuditEvent | Actor, action, target, timestamp, request ID and safe metadata; includes booking, payment, verification and commission-rule actions |

All money values are stored as integer minor units (e.g. paise) with currency explicitly recorded. Store timestamps in UTC; property-local dates and time zones must be handled explicitly for stay dates. Do not use floating-point arithmetic for money.

Inventory design must select either room-type quantity per night or individually identified units. Enforce the selected model with PostgreSQL transactions, appropriate row locks/constraints and indexes.

## 7. Booking and payment state machines

### Booking

```mermaid
stateDiagram-v2
  [*] --> AWAITING_PAYMENT: inventory held and order created
  AWAITING_PAYMENT --> CONFIRMED: instant mode + verified payment + inventory revalidated
  AWAITING_PAYMENT --> PENDING_OWNER_APPROVAL: owner-approval mode + verified payment
  AWAITING_PAYMENT --> PAYMENT_FAILED: payment failed
  AWAITING_PAYMENT --> EXPIRED: payment/hold deadline expires
  PENDING_OWNER_APPROVAL --> CONFIRMED: owner approves + inventory revalidated
  PENDING_OWNER_APPROVAL --> REJECTED: owner rejects
  PENDING_OWNER_APPROVAL --> APPROVAL_EXPIRED: approval deadline expires
  PENDING_OWNER_APPROVAL --> INVENTORY_CONFLICT: inventory revalidation fails
  REJECTED --> REFUND_PENDING: refund/void required
  APPROVAL_EXPIRED --> REFUND_PENDING: refund/void required
  INVENTORY_CONFLICT --> REFUND_PENDING: refund/void required
  CONFIRMED --> CANCELLED: eligible cancellation
  CONFIRMED --> COMPLETED: stay ends
  PAYMENT_FAILED --> [*]
  EXPIRED --> [*]
  CANCELLED --> [*]
  COMPLETED --> [*]
```

State names may be refined during implementation, but the following business invariants are mandatory:

- A booking is never confirmed based only on a browser redirect or frontend callback.
- Instant mode confirms only after server-side payment verification and inventory validation.
- Owner-approval mode remains `PENDING_OWNER_APPROVAL` until an authorized owner approves it within the configured deadline.
- Owner approval must revalidate inventory before confirmation.
- Rejection, timeout and failed inventory revalidation must trigger the configured refund/void/reconciliation path.
- Invalid transitions are rejected server-side and recorded where required.
- Every transition that affects booking, payment, inventory or money is auditable and idempotent.

### Payment

Payment states are independent from booking states. Suggested states include `CREATED`, `PENDING`, `AUTHORIZED` (only if supported by the selected provider flow), `SUCCEEDED`, `FAILED`, `VOID_PENDING`, `VOIDED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED` and `REFUNDED`.

- Gateway events are signature-verified, deduplicated and reconciled.
- A payment success does not automatically imply booking confirmation; the booking mode and inventory checks still apply.
- A payment arriving after hold expiry or after owner rejection/timeout enters a defined reconciliation/compensation path.
- The production state transitions must match the Razorpay integration and the approved authorization/capture policy.

### Refund

Refund processing is tracked independently. Store requested amount, reason, provider reference, status, timestamps and idempotency reference. Partial refunds must not incorrectly mark the entire payment as refunded. Reconcile local refund state with provider records.

## 8. Rate limiting, security and reliability

- Use Redis-backed API limits; apply stricter policies to login/OTP, booking, payment-order creation, reviews and admin endpoints.
- Cloudflare edge controls are supplementary; enforce limits in the API too.
- Use a managed authentication provider or well-maintained session library for MVP. Do not build custom password/session cryptography.
- If passwords are handled by the chosen provider, password hashing and credential lifecycle are the provider's responsibility. If ADIVKA ever handles passwords directly, use a current, approved password-hashing algorithm and parameters; never store plaintext passwords.
- Use secure HTTP-only, Secure and SameSite cookies where applicable; apply CSRF protection to cookie-authenticated state-changing requests.
- Enforce RBAC plus object-level ownership checks; never trust owner IDs supplied by clients.
- Use strict CORS allowlists, security headers, CSP, input validation and Prisma's parameterized query mechanisms; avoid unsafe raw SQL.
- Verify Razorpay webhook signatures and process events idempotently.
- Restrict upload type, size and access; validate Cloudinary upload workflows and never expose privileged credentials in the browser.
- Keep secrets in the host secret manager/environment; never commit or expose frontend secrets.
- Maintain database backups, tested restore procedures, audit logs, structured logs, request IDs, health checks and error monitoring.
- Do not log PII, passwords, session tokens, payment secrets or unnecessary gateway payloads.
- Apply least privilege to database users, service credentials and admin actions.
- Validate India-specific KYC, tax, payout, refund and payment-provider obligations before production.

## 9. Project structure

```text
adivka/
├── apps/
│   ├── web/                         # Next.js guest, owner and admin UI
│   ├── api/                         # NestJS modular REST API
│   └── worker/                      # BullMQ background jobs
├── packages/
│   ├── shared-types/                # Shared TypeScript types
│   ├── validation/                  # Shared Zod schemas
│   └── config/                      # Shared lint/TS/config where appropriate
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── infrastructure/                  # Docker Compose, deployment and environment templates
├── tests/
│   ├── e2e/
│   ├── integration/
│   └── test-data/
├── docs/                             # Requirements and project documentation
└── design/                           # Product and technical design documents
```

### Suggested API module structure

```text
apps/api/src/
├── auth/
├── users/
├── owners/
├── properties/
├── property-verification/
├── availability/
├── bookings/
├── payments/
├── refunds/
├── commissions/
├── reviews/
├── wishlist/
├── notifications/
├── support/
├── payouts/
├── admin/
├── common/                           # guards, filters, interceptors, logging
└── health/
```

### Suggested frontend feature structure

```text
apps/web/src/
├── app/
│   ├── (auth)/
│   ├── (guest)/
│   ├── (owner)/
│   └── (admin)/
├── components/
│   ├── ui/                            # shadcn/ui components
│   ├── layout/
│   ├── booking/
│   ├── property/
│   └── forms/
├── features/
│   ├── auth/
│   ├── search/
│   ├── properties/
│   ├── bookings/
│   ├── payments/
│   ├── wishlist/
│   ├── owner-dashboard/
│   └── admin/
├── hooks/
├── lib/
├── services/                          # typed API client functions
└── types/
```

The exact workspace layout may be adjusted to match the repository, but it must remain consistent with the package manager, framework and tooling selected in `design/technology.md`. Do not introduce a second backend framework or database.

## 10. Assumptions and open decisions

- [x] Technical stack is governed by `design/technology.md`; this architecture follows it.
- [x] Booking supports both instant confirmation and owner approval according to the property's configured mode.
- [ ] Decide room inventory model: room-type quantity per night or individually identified units.
- [ ] Finalize owner approval deadline and the Razorpay authorization/capture/void/refund strategy after provider validation.
- [ ] Define cancellation, refund, commission calculation, taxes and owner payout workflows.
- [ ] Finalize commission rate, calculation basis, effective-date/versioning and tax treatment.
- [ ] Select managed authentication/session provider and transactional email provider.
- [ ] Confirm whether guest, owner and admin experiences share one Next.js app (recommended initially) or separate apps.
- [ ] Confirm search ranking and geo-search needs; add a dedicated search service only when measured needs justify it.
- [ ] Confirm data retention, privacy notice, verification evidence handling and applicable Indian marketplace/payment obligations.

## 11. Booking, payment and operational invariants

- The API rechecks availability against PostgreSQL when creating and confirming a booking; UI and Redis cache are never authoritative.
- Create a temporary inventory hold. Payment and owner-approval holds use explicitly configured deadlines and expiry behavior.
- Use PostgreSQL transactions and row locks or suitable constraints to prevent overlapping inventory claims and negative inventory.
- Booking, payment and refund have separate state machines.
- Instant booking confirmation requires verified payment and inventory validation.
- Owner-approval booking remains pending until authorized owner approval; approval revalidates inventory.
- Rejection, timeout, inventory loss and late payment must follow explicit compensation/reconciliation paths.
- Create payment orders server-side; verify signed Razorpay webhooks; persist gateway references/events and process idempotently. A repeated webhook must not double-confirm or double-refund.
- A payment success arriving after hold expiry must enter a defined reconciliation/compensation path, not silently confirm unavailable inventory.
- Commission rule, version, rate, calculation basis, amount and currency are snapshotted for each booking; future rule changes do not rewrite history.
- Financial changes and sensitive state transitions create audit events.
- Notification failure does not roll back a valid booking; queue and retry notifications.
- Reconcile local payment/refund records against gateway records.

### Security and operations baseline

Use `GUEST`, `OWNER` and `ADMIN` roles plus object-level ownership checks on every protected resource. Use the selected managed authentication/session solution; secure HTTP-only, Secure, SameSite cookies where applicable, CSRF protection for cookie sessions and MFA for admins. Validate path/query/body data, prevent mass assignment, enforce body/upload limits, timeouts and pagination (initial maximum page size suggestion: 50), strict CORS, security headers/CSP, private database access, least-privilege secrets and dependency scanning.

Use local, staging and production environments with separate databases and gateway credentials. CI runs lint, type-check, unit/integration tests, builds and dependency/security scans. Deploy to staging, run smoke tests, then approve production. Use backward-compatible Prisma migrations and a rollback plan. Add request IDs, structured logs, health checks, graceful shutdown, alerts, backups and a verified restore drill.

### Cache and scaling

Cache public property details, static metadata and suggestions when useful. Redis may coordinate jobs, rate limits and short-lived cache, but never decide final availability. Start with PostgreSQL indexes and pagination; add Meilisearch/OpenSearch only when measured search needs require it. Begin with one API deployment, one worker and managed data services. Clarify concurrency and load-test before making capacity claims. Avoid Kubernetes, Kafka and microservices initially.
