# ADIVKA — System Architecture

**Document status:** Architecture baseline v1.1
**Business decisions confirmed:** 2026-12-01
**Technology alignment:** Approved ADIVKA design and technology stack

## Confirmed Business Decisions

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. Initial product operations, currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and administrator oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. Each property or applicable booking policy must specify its confirmation mode. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized administrator and snapshotted on each booking. No owner subscription revenue is included in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Architecture Style

ADIVKA will initially use a **modular monolith architecture**.

The application will have a Next.js frontend and a NestJS backend organized into well-defined business modules. The backend will expose REST APIs and use PostgreSQL as its authoritative persistent database.

This approach provides:

- Clear separation of business responsibilities.
- Simpler initial development and deployment than microservices.
- Centralized transactional handling for bookings and financial operations.
- Easier testing and debugging.
- The ability to extract independent services later if actual scale and operational requirements justify it.

Microservices and Kubernetes are not initial architectural requirements.

## 2. Logical Architecture

```text
                         Guest / Owner / Admin
                                  |
                                  v
                         Browser / Web Client
                                  |
                                  v
                       Next.js + React Application
                                  |
                             HTTPS / REST
                                  |
                                  v
                          NestJS Backend API
                                  |
                +-----------------+-----------------+
                |                 |                 |
                v                 v                 v
          Authentication     Marketplace       Booking &
          & Authorization     Modules           Payments
                |                 |                 |
                |          +------+-------+         |
                |          |      |       |         |
                |          v      v       v         v
                |       Property Search Inventory Commission
                |       Management        & Rates   & Finance
                |          |      |       |         |
                +----------+------+-------+---------+
                                  |
                                  v
                          Prisma Data Access
                                  |
                                  v
                              PostgreSQL
                                  |
                +-----------------+------------------+
                |                 |                  |
                v                 v                  v
              Redis             BullMQ           External APIs
                |                 |                  |
                |                 v          +-------+--------+
                |             Background     |       |        |
                |               Jobs         v       v        v
                |                         Razorpay Cloudinary Maps
                |                                      |
                v                                      v
           Cache / Queue                         Email Provider

                   Monitoring: Sentry + Structured Logs
```

## 3. Technology Decisions

The following technologies are approved for the initial architecture.

| Layer | Technology |
|---|---|
| Programming language | TypeScript |
| Frontend | Next.js + React |
| Styling and UI | Tailwind CSS + shadcn/ui |
| Backend | NestJS |
| API style | REST with JSON |
| API versioning | `/api/v1` |
| API documentation | OpenAPI/Swagger |
| Shared validation | Zod and NestJS validation pipes |
| Database | PostgreSQL |
| ORM and migrations | Prisma |
| Cache and temporary data | Redis |
| Background processing | BullMQ |
| Authentication | Managed authentication and session library |
| Payments | Razorpay, subject to provider approval |
| Media storage | Cloudinary |
| Maps | Google Maps or Mapbox — provider selection pending |
| Transactional email | Provider such as Resend |
| Edge and DNS | Cloudflare |
| Monitoring | Sentry and structured logs |
| Unit and integration tests | Vitest or Jest, Supertest |
| Frontend tests | React Testing Library |
| End-to-end tests | Playwright |
| CI/CD | GitHub Actions |
| Local infrastructure | Docker Compose |
| Package manager | pnpm |
| Runtime | Node.js 22 LTS or newer supported LTS |

## 4. Backend Module Boundaries

Each NestJS module must have clearly defined responsibilities. Controllers should remain thin, with business rules implemented in services and data access handled through appropriate Prisma-based repositories or services.

### 4.1 Identity and Access Module

Responsibilities:

- User profile management.
- Managed authentication integration.
- Session handling.
- Role and permission enforcement.
- Owner and resource authorization.
- Contact verification and account recovery integration.

Authentication and session security must follow the selected provider's supported architecture. ADIVKA should not introduce unnecessary custom authentication primitives.

### 4.2 Owner and Verification Module

Responsibilities:

- Owner profiles.
- Owner verification submissions.
- Verification status management.
- Administrative review and approval.
- Owner-to-property authorization.

Only verified and approved owners may publish properties.

### 4.3 Property Management Module

Responsibilities:

- Property creation and management.
- Property verification and publication.
- Room types and facilities.
- Property policies and media.
- Property ownership validation.

### 4.4 Inventory and Rate Management Module

Responsibilities:

- Date-based inventory.
- Room availability.
- Rate plans.
- Pricing rules.
- Inventory holds and expiry.
- Concurrency-safe allocation.

PostgreSQL must remain the authoritative source for inventory and availability decisions.

### 4.5 Search and Discovery Module

Responsibilities:

- Property search.
- Destination and location filtering.
- Amenities and property-type filtering.
- Sorting and pagination.
- Availability-aware search results.

Search caches may improve performance, but booking operations must revalidate authoritative inventory.

### 4.6 Booking Module

Responsibilities:

- Booking creation.
- Price snapshots.
- Booking state transitions.
- Instant-confirmation workflow.
- Owner-approval workflow.
- Cancellation and expiry.
- Booking history and audit events.

The booking service must enforce the selected confirmation mode and must not rely on frontend decisions.

### 4.7 Payment and Refund Module

Responsibilities:

- Razorpay order creation.
- Server-side payment verification.
- Webhook signature validation.
- Idempotent event processing.
- Refund initiation and status tracking.
- Payment reconciliation.

Payment and refund state machines must remain separate from booking state.

### 4.8 Commission and Finance Module

Responsibilities:

- Commission configuration.
- Commission calculations.
- Booking-time financial snapshots.
- Owner earnings.
- Payout records.
- Financial reconciliation and reports.

Historical commission snapshots must remain unchanged when future commission rules are modified.

### 4.9 Engagement and Support Module

Responsibilities:

- Wishlist.
- Reviews and moderation.
- Support tickets.
- Guest and owner notifications.

### 4.10 Administration and Reporting Module

Responsibilities:

- User and owner administration.
- Property verification and moderation.
- Booking and payment monitoring.
- Commission and promotion configuration.
- Financial and operational reporting.
- Auditable administrative actions.

## 5. Database and Data Consistency

PostgreSQL is the authoritative persistent data store.

Prisma will manage database access, schema definitions, and migrations.

The core data model should include:

- User
- OwnerProfile
- Property
- PropertyVerification
- RoomType
- InventoryDay
- RatePlan
- Booking
- Payment
- Refund
- Review
- Coupon
- Wishlist
- Notification
- SupportTicket
- Payout
- AuditEvent

### 5.1 Transactional Requirements

Critical booking and financial operations must use appropriate database transactions and constraints.

Examples include:

- Creating a booking and its inventory allocation.
- Reserving multiple nights without partial allocation.
- Updating booking state and recording corresponding audit events.
- Processing commission snapshots.
- Creating refund or payout records with appropriate state transitions.

Transactions alone do not automatically prevent every concurrency problem. Inventory allocation must use a carefully designed strategy based on PostgreSQL constraints, locking, conditional updates, and transactions.

### 5.2 Inventory Consistency

- Inventory must be represented at the appropriate property, room-type, and date level.
- Availability must be checked on the backend.
- Inventory allocation must be safe under simultaneous requests.
- Inventory must never become negative.
- Expiring holds must release inventory exactly once.
- Redis must not be treated as the authoritative inventory store.
- Concurrent attempts to reserve the last available unit must be tested.

## 6. Booking and Payment Consistency

Booking, payment, and refund must be modeled as separate state machines with explicitly validated transitions.

### 6.1 Common Booking Sequence

1. Guest selects property, room, dates, and occupancy.
2. Backend validates availability and calculates authoritative pricing.
3. Backend creates an expiring inventory hold.
4. Backend creates the applicable Razorpay payment order.
5. Guest completes the provider payment process.
6. Backend verifies payment through trusted provider information.
7. Backend follows the property's configured booking confirmation mode.
8. Relevant state transitions and audit events are persisted.

### 6.2 Instant-Confirmation Workflow

1. Validate the booking request and inventory.
2. Create the expiring inventory hold.
3. Create the payment order.
4. Verify payment server-side.
5. Revalidate inventory and required booking conditions.
6. Confirm the booking only after successful payment verification and inventory validation.
7. Record the payment and booking state transitions.
8. Process notifications asynchronously.

A frontend redirect or payment success callback must never independently confirm a booking.

### 6.3 Owner-Approval Workflow

1. Validate the request and atomically hold inventory for two hours in `PENDING_OWNER_APPROVAL`, without a payment record or order.
2. Notify the guest and property owner; only that owner or an administrator can decide before the backend deadline.
3. On approval, transactionally require the active hold, extend it for 15 minutes, create the payment record, and notify the guest.
4. Create a Razorpay order server-side when the guest starts payment. Confirm only after server-side verification of captured payment and inventory validation.
5. On rejection or two-hour timeout, close the request and release the hold. On payment timeout, expire booking/payment and release inventory exactly once.
6. Route late authorization/capture and inventory inconsistencies to payment review; they cannot confirm the booking.

The booking remains `PENDING_OWNER_APPROVAL` until an authorized owner/admin decision or the two-hour timeout. Inventory remains reserved while waiting. The approved payment window after approval is 15 minutes.

### 6.4 Idempotency and Failure Recovery

- Provider webhooks must be authenticated.
- Repeated provider events must not create duplicate transitions.
- Out-of-order events must not create invalid final states.
- Background workers must support safe retries.
- Ambiguous payment outcomes must be reconciled.
- Late payment events after hold expiry must follow a defined compensation process.
- Refund operations must be safe against duplicate execution.
- Critical operations must maintain an auditable history.

## 7. Redis and Background Processing

Redis and BullMQ will support asynchronous and performance-related workloads.

Potential background jobs include:

- Inventory hold expiry.
- Booking notifications.
- Payment reconciliation.
- Refund status reconciliation.
- Email delivery.
- Support notifications.
- Scheduled operational tasks.

Background jobs must be idempotent, retry-safe, and observable.

A job failure must not silently corrupt booking, payment, inventory, or financial state.

Redis is an infrastructure component, not the source of truth for bookings, inventory, payments, or commission records.

## 8. External Integrations

### 8.1 Razorpay

Used for India-focused payment processing.

The integration must support the approved payment flow, server-side verification, webhook authentication, refunds, and reconciliation.

Production use depends on provider approval and validation of supported capabilities.

### 8.2 Cloudinary

Used for property images and media storage.

Uploads must enforce supported file types, size limits, and appropriate access controls.

### 8.3 Maps and Geocoding

Google Maps or Mapbox may be used for property location display and geocoding.

The final provider selection remains open.

### 8.4 Transactional Email

A transactional email provider such as Resend may be used for booking updates, verification, and operational notifications.

Email delivery must not control authoritative booking or payment state.

## 9. Deployment Topology

The initial deployment should use managed infrastructure where practical.

Logical deployment:

- Next.js frontend hosted on Vercel or another suitable managed Next.js platform.
- NestJS API and background workers hosted using managed containers.
- Managed PostgreSQL database.
- Managed Redis service.
- Cloudinary for media.
- Cloudflare for edge and DNS services.
- Sentry for error monitoring.

Development, staging, and production environments must be isolated.

Docker Compose should provide reproducible local development infrastructure.

GitHub Actions should run automated checks and approved deployment workflows.

Secrets must be stored in appropriate environment or secret-management services and must never be committed to source control.

## 10. Security Architecture

- Authentication must use the selected managed authentication and session provider.
- Authorization must be enforced on the backend.
- Resource ownership must be checked for every protected operation.
- Sensitive owner, guest, verification, and financial information must be restricted.
- API requests must be validated using appropriate shared schemas and backend validation.
- HTTPS must be enforced in deployed environments.
- Appropriate CORS, CSRF protections where applicable, secure headers, and Content Security Policy must be configured.
- Payment webhooks must use provider-supported signature verification.
- Sensitive operations must be auditable.
- Secrets and personal information must be redacted from logs.
- File uploads must enforce content and size restrictions.
- Rate limits must protect sensitive and publicly exposed endpoints.

## 11. Observability and Monitoring

Use structured logs with request and correlation identifiers.

Sentry and suitable monitoring tools should track:

- API errors and latency.
- Authentication and authorization failures.
- Payment verification failures.
- Webhook processing errors.
- Booking confirmation delays.
- Owner-approval timeouts.
- Inventory hold expiry failures.
- Background job failures and queue backlog.
- Database health and transaction problems.
- External provider availability.

Logs must not contain passwords, session tokens, payment secrets, or unnecessary personal data.

Critical operational failures must generate actionable alerts.

## 12. Testing Strategy

Testing must validate architecture boundaries and critical business behavior.

Required coverage includes:

- Unit tests for business logic and state transitions.
- API integration tests using Supertest.
- PostgreSQL and Prisma integration tests.
- Frontend component tests.
- Playwright end-to-end tests.
- Concurrent inventory allocation tests.
- Payment webhook signature and idempotency tests.
- Instant-confirmation and owner-approval workflow tests.
- Commission snapshot immutability tests.
- Refund and reconciliation tests.
- Security and authorization tests.
- Performance and recovery tests.

Critical tests must run in CI before release.

## 13. Architecture Decisions Still Required

The following decisions remain open and must be resolved before the relevant production capabilities are enabled:

1. Maps and geocoding provider.
2. Transactional email provider and any SMS/WhatsApp provider.
3. Production hosting and managed infrastructure selection.
4. Inventory allocation strategy and exact database constraints.
5. Inventory hold duration and owner-approval deadline.
6. Razorpay authorization/capture strategy for owner-approval bookings.
7. Cancellation, refund, and failed-booking compensation policies.
8. Commission rate, calculation basis, rounding, tax, and settlement rules.
9. GST, invoicing, owner KYC, and applicable marketplace obligations.
10. Production backup, recovery, monitoring, and availability targets.

These decisions must be documented and validated before the affected production workflows are launched.
