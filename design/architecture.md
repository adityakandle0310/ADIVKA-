# ADIVKA Architecture

## 1. Architecture principles

- Start as a **modular monolith**: one API deployment with explicit business modules; a separately run worker uses the same codebase.
- PostgreSQL is the source of truth for properties, inventory, bookings and payment records.
- Redis is an optimization and coordination layer, never the final authority for booking availability.
- Payment and booking state are separate state machines.
- All sensitive operations enforce authorization on the server.
- Keep MVP infrastructure managed and observable; scale from measurements.

## 2. High-level component diagram

```mermaid
flowchart TD
  Actor[Guest / Owner / Admin] --> Edge[DNS + CDN + edge protection]
  Edge --> Web[Next.js Web App]
  Web --> API[NestJS REST API]

  API --> Auth[Authentication + RBAC]
  API --> DB[(PostgreSQL)]
  API --> Redis[(Redis)]
  API --> Media[Cloudinary]
  API --> Gateway[Razorpay]

  Redis --> Queue[BullMQ queues]
  Queue --> Worker[Background worker]
  Worker --> DB
  Worker --> Email[Transactional email / SMS]

  Gateway --> Hook[Payment webhook endpoint]
  Hook --> API
  API --> Observability[Logs / Sentry / metrics]
  Worker --> Observability
```

## 3. Component responsibilities

| Component | Responsibilities |
|---|---|
| Next.js Web App | Public property pages, search UI, guest booking journey, owner dashboard, admin interface; no direct database access or secret keys |
| NestJS API | Business rules, request validation, authentication, authorization, transaction boundaries, REST responses |
| Auth / RBAC | User identity, session lifecycle, role checks and ownership checks |
| Property module | Property profile, room types, amenities, listing status and owner editing |
| Verification module | Verification evidence, verification status, checker and checked-at timestamp; no unsupported trust claims |
| Availability module | Date-based inventory and price lookup; authoritative checks occur in PostgreSQL transactions |
| Booking module | Booking lifecycle, temporary inventory holds, owner approval, cancellation and completion |
| Payment module | Payment order creation, signed webhook processing, payment state, refund records and reconciliation |
| Reviews module | Reviews allowed only for eligible completed stays; moderation controls |
| Admin module | Property review, user/property actions, support/dispute tools and audit trail |
| Redis + BullMQ | Distributed rate limiting, short-lived cache, delayed jobs and retryable background work |
| Worker | Hold expiry, notification delivery, reminders, payment reconciliation and other asynchronous tasks |
| Cloudinary | Image upload, transformations and image delivery |
| Observability | Structured logs, request IDs, error reporting, health checks and operational alerts |

## 4. Data flow

### Property discovery

1. Browser requests public search or property page.
2. Web app calls the API with location, dates, guest count and filters.
3. API validates query and applies rate limits.
4. API queries PostgreSQL with pagination and indexed filters.
5. Cached public data may be used where safe; current inventory is rechecked before booking.
6. API returns a stable response shape and pagination metadata.

### Booking and payment

1. Guest submits property, room type, dates and guest count.
2. API authenticates user, validates dates and checks availability.
3. API creates an expiring inventory hold inside a database transaction, preventing overlapping confirmed/held inventory according to the chosen inventory model.
4. If owner approval is required, booking enters `PENDING_OWNER`; otherwise it proceeds to payment.
5. API creates a gateway order server-side and stores its reference.
6. Guest completes payment with the gateway's hosted/secure payment UI.
7. Gateway webhook is signature-verified; event processing is idempotent.
8. API reconciles payment result and transitions booking/payment state in a transaction.
9. Worker sends confirmation and schedules relevant reminders.
10. Expiry/reconciliation jobs release expired holds and identify mismatches.

Never trust a client-side payment-success callback as proof of payment. Do not store card number or CVV.

## 5. API design

Use versioned REST endpoints under `/api/v1`. Use JSON, consistent error envelopes, pagination and OpenAPI documentation. Validate every request and response boundary.

| Domain | Example endpoints |
|---|---|
| Auth | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/me` |
| Properties | `GET /api/v1/properties`, `GET /api/v1/properties/:id`, `POST /api/v1/owner/properties`, `PATCH /api/v1/owner/properties/:id` |
| Availability | `GET /api/v1/properties/:id/availability` |
| Bookings | `POST /api/v1/bookings`, `GET /api/v1/bookings/:id`, `POST /api/v1/bookings/:id/cancel`, owner approval/decline endpoints |
| Payments | `POST /api/v1/bookings/:id/payment-order`, `POST /api/v1/payments/webhook` |
| Reviews | `POST /api/v1/bookings/:id/review`, `GET /api/v1/properties/:id/reviews` |
| Admin | `GET /api/v1/admin/properties/pending`, admin verification and audit endpoints |

API rules:

- Use `401` for unauthenticated, `403` for forbidden, `404` where resource visibility requires it, `409` for inventory/state conflicts, `422` for validation failures and `429` for rate limits.
- Use idempotency keys for booking/payment creation where retrying could duplicate an operation.
- Do not expose internal stack traces or sensitive gateway payloads.
- Enforce object-level authorization for every owner/guest resource.

## 6. Core data models

| Model | Key fields / relationships |
|---|---|
| User | `id`, verified contact, role, auth/session reference, created/updated timestamps |
| OwnerProfile | `userId`, owner verification state, contact/business details as required |
| Property | `ownerId`, name, description, address/location, status, policies, timestamps |
| RoomType | `propertyId`, name, capacity, inventory strategy, base price, amenities |
| Inventory / Availability | `roomTypeId`, date, units available, price; or individual unit/date ranges if chosen |
| Booking | `guestId`, `propertyId`, `roomTypeId`, check-in/out, guest count, status, hold expiry, price snapshot |
| Payment | `bookingId`, gateway, order/payment references, amount, currency, status, idempotency reference |
| Refund | `paymentId`, amount, reason, gateway refund reference, status |
| Review | `bookingId`, `guestId`, `propertyId`, rating, text, moderation state |
| PropertyVerification | `propertyId`, checks/evidence references, status, verifiedBy, verifiedAt, expiry/recheck date |
| AuditLog | actor, action, target, timestamp, request ID and safe metadata |

All money values are stored as integer minor units (e.g. paise) with currency explicitly recorded. Store timestamps in UTC; property-local dates and time zone must be handled explicitly for stay dates.

## 7. Booking and payment state machines

### Booking

```mermaid
stateDiagram-v2
  [*] --> PENDING_OWNER
  [*] --> AWAITING_PAYMENT
  PENDING_OWNER --> AWAITING_PAYMENT: owner approves
  PENDING_OWNER --> REJECTED: owner declines
  PENDING_OWNER --> CANCELLED: guest/system cancels
  AWAITING_PAYMENT --> CONFIRMED: verified payment
  AWAITING_PAYMENT --> CANCELLED: payment/hold expires
  CONFIRMED --> CANCELLED: eligible cancellation
  CONFIRMED --> COMPLETED: stay ends
```

The exact transition policy and whether owner approval precedes payment must be finalized. Invalid transitions must be rejected server-side.

### Payment

Payment states are independent, e.g. `CREATED`, `PENDING`, `SUCCEEDED`, `FAILED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`. Gateway events are deduplicated and reconciled. Booking confirmation requires the configured payment policy to be satisfied.

## 8. Rate limiting, security and reliability

- Redis-backed API limits; stricter policies for login/OTP, booking, payment order, reviews and admin endpoints.
- Cloud edge controls are supplementary; enforce limits in the API too.
- Request body size, pagination maximum, timeouts and database query limits.
- Secure HTTP-only cookies or a vetted auth/session mechanism; CSRF protection where cookie-based auth requires it.
- RBAC plus object-level ownership checks; never trust owner IDs supplied by clients.
- CORS allowlist, security headers, CSP, input validation and parameterized queries.
- Verify webhook signatures and process events idempotently.
- Secrets in host secret manager/environment; never commit or expose frontend secrets.
- Database backups, tested restore, audit logs, structured logs, request IDs, health checks and error monitoring.
- No PII or payment secrets in logs.

## 9. Project structure

```text
adivka/
├── apps/
│   ├── web/                     # Next.js guest, owner and admin UI
│   ├── api/                     # NestJS modular REST API
│   └── worker/                  # BullMQ background jobs
├── packages/
│   ├── shared-types/            # Shared API types (no secrets/business duplication)
│   ├── validation/              # Shared request/form schemas
│   └── config/                  # Shared lint/TS/config where appropriate
├── prisma/                       # Schema and migrations (or under apps/api)
├── infrastructure/               # Docker, deployment and environment templates
├── docs/                         # Project documentation
└── design/                       # Product and technical design documents
```

### Suggested API module structure

```text
apps/api/src/
├── auth/ users/ owners/
├── properties/ property-verification/
├── availability/ bookings/
├── payments/ refunds/ reviews/
├── notifications/ support/ admin/
└── common/                       # guards, filters, interceptors, logging
```

### Detailed directory structure

```text
adivka/
├── apps/
│   ├── web/                         # Next.js frontend
│   │   ├── public/
│   │   │   ├── images/
│   │   │   └── icons/
│   │   └── src/
│   │       ├── app/
│   │       │   ├── (auth)/
│   │       │   ├── (guest)/
│   │       │   ├── (owner)/
│   │       │   ├── (admin)/
│   │       │   ├── api/             # Frontend route handlers if needed
│   │       │   ├── layout.tsx
│   │       │   └── globals.css
│   │       ├── components/
│   │       │   ├── ui/
│   │       │   ├── layout/
│   │       │   ├── booking/
│   │       │   ├── property/
│   │       │   └── forms/
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── search/
│   │       │   ├── properties/
│   │       │   ├── bookings/
│   │       │   ├── payments/
│   │       │   └── owner-dashboard/
│   │       ├── hooks/
│   │       ├── lib/
│   │       ├── services/             # API client functions
│   │       ├── store/
│   │       ├── types/
│   │       └── middleware.ts
│   │
│   └── api/                          # NestJS backend
│       └── src/
│           ├── main.ts
│           ├── app.module.ts
│           ├── common/
│           │   ├── decorators/
│           │   ├── guards/
│           │   ├── filters/
│           │   ├── interceptors/
│           │   ├── pipes/
│           │   └── utils/
│           ├── config/
│           ├── database/
│           │   ├── prisma/
│           │   └── migrations/
│           ├── modules/
│           │   ├── auth/
│           │   ├── users/
│           │   ├── properties/
│           │   ├── property-availability/
│           │   ├── search/
│           │   ├── bookings/
│           │   ├── payments/
│           │   ├── refunds/
│           │   ├── reviews/
│           │   ├── owner/
│           │   ├── notifications/
│           │   ├── support/
│           │   └── admin/
│           ├── jobs/                  # Background jobs
│           └── health/
│
├── packages/
│   ├── shared-types/                  # Shared TypeScript types
│   ├── validation/                    # Shared validation schemas
│   └── config/                        # Shared lint/TS configuration
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
│
├── tests/
│   ├── e2e/
│   ├── integration/
│   └── test-data/
│
├── infrastructure/
│   ├── docker/
│   ├── scripts/
│   └── deployment/
│
├── docs/
│   ├── api/
│   └── development/
│
├── design/
│   ├── technology.md
│   ├── architecture.md
│   ├── project.md
│   ├── implementation_plan.md
│   ├── test.md
│   └── folder_structure.md
│
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── deploy.yml
│
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
└── README.md
```

## 10. Assumptions and open questions

- [ ] Confirm existing repository language/framework and adapt the proposed stack rather than overwriting established implementation.
- [ ] Decide room inventory model: room-type quantity per night or individually identified units.
- [ ] Decide owner approval timing, hold expiry and payment-before/after-approval policy.
- [ ] Define cancellation, refund, commission, taxes and owner payout workflows.
- [ ] Define whether guest/owner/admin dashboards share one Next.js app or separate apps.
- [ ] Confirm search ranking, geo-search needs and when a dedicated search service is justified.
- [ ] Confirm data retention, privacy notice, verification evidence handling and applicable marketplace/payment obligations.

## 11. Booking, payment and operational invariants

- The API rechecks availability against PostgreSQL when creating/confirming a booking; UI and Redis cache are never authoritative.
- Create a temporary inventory hold. Owner-approval holds expire after a configurable business-defined period.
- Use PostgreSQL transactions and row locks or suitable constraints to prevent overlapping inventory claims and negative inventory.
- Booking, payment and refund have separate state machines.
- Create payment orders server-side; verify signed Razorpay webhooks; persist gateway references/events and process idempotently. A repeated webhook must not double-confirm or double-refund.
- A payment success arriving after hold expiry must enter a defined reconciliation/compensation path, not silently confirm unavailable inventory.
- Notification failure does not roll back a valid booking; queue and retry notifications.
- Reconcile local payment/refund records against gateway records.

### Security and operations baseline

Use `GUEST`, `OWNER`, `ADMIN` roles plus object-level ownership checks on every protected resource. Secure sessions with HTTP-only, Secure, SameSite cookies where applicable; use CSRF protection for cookie sessions and MFA for admins. Validate path/query/body data, prevent mass assignment, enforce body/upload limits, timeouts and pagination (initial maximum page size suggestion: 50), strict CORS, security headers/CSP, private database access, least-privilege secrets and dependency scanning.

Suggested starting rate limits to tune: login/OTP request 5 per 15 minutes per IP/account; OTP verification 5 per 10 minutes; password reset 3 per 15 minutes; search 60/min/IP; property details 120/min/IP; booking and payment-order creation 5 per 10 minutes/user; reviews 3/hour/user. Rate-limit keys should reflect IP, user, owner or admin identity as appropriate. Admin actions need tight limits and audit logs.

Use local, staging and production environments with separate databases and gateway credentials. CI runs lint, type-check, unit/integration tests, builds and dependency/security scans; deploy to staging, run smoke tests, then approve production. Use backward-compatible migrations and a rollback plan. Add request IDs, structured logs, health checks, graceful shutdown, alerts, backups and a verified restore drill.

### Cache and scaling

Cache public property details, static metadata and suggestions when useful. Redis may coordinate jobs and limits, but never decide final availability. Start with PostgreSQL indexes and pagination; add Meilisearch/OpenSearch only when measured search needs require it. For roughly 500 registered users, begin with one API deployment, one worker and managed data services. Clarify concurrency and load-test before making capacity claims. Avoid Kubernetes, Kafka and microservices initially.
