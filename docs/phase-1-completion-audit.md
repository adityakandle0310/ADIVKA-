# ADIVKA Phase 1 Completion Audit

**Audit date:** 2026-12-13 | **Baseline commit:** `c67a487` (`main`) | **Completion branch:** `codex/phase-1-completion`
**Scope:** Baseline repository plus the implementation currently on the completion branch.

This audit checks working behavior and evidence, not merely the presence of a model or screen. “Complete” means implemented in this repository; it does not imply an external provider or local infrastructure was exercised. Provider, business-policy, and environment blockers are called out separately.

## Repository and development foundation

| Requirement | Status | Evidence and gap |
|---|---|---|
| Approved stack and workspace | COMPLETE | Root [`package.json`](../package.json), `pnpm-workspace.yaml`, `frontend/`, and `backend/` use Next.js/React, NestJS, Prisma/PostgreSQL, Redis/BullMQ and TypeScript. |
| Type checking, linting, environment validation | COMPLETE | Workspace scripts, ESLint, Prettier, `format`/`format:check`, CI formatting check, and Zod environment validation are configured. Local checks pass. |
| Local PostgreSQL/Redis Compose services | PARTIALLY IMPLEMENTED | [`docker-compose.yml`](../docker-compose.yml) defines health checks, restart behavior and persistent named volumes. `docker compose config --quiet` passes. PostgreSQL and Redis are not running locally, so service readiness and database integration are unverified here. |
| CI | COMPLETE | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) installs dependencies, deploys migrations and seeds a disposable PostgreSQL database, then runs lint, typecheck, tests and builds. The remote workflow result for this branch was not verified from this environment. |
| Reproducible staging deployment | NOT IMPLEMENTED | Local setup is documented in [`README.md`](../README.md); no staging deployment configuration, deployed environment, smoke test or recovery evidence exists. |

## Authentication, accounts and authorization

| Requirement | Status | Evidence and gap |
|---|---|---|
| Registration, login, logout, current user | PARTIALLY IMPLEMENTED | Email/password account flows and server-validated identity are implemented. The production database migration and Redis sessions were not exercised because local PostgreSQL/Redis are stopped. |
| Secure sessions, CSRF and revocation | PARTIALLY IMPLEMENTED | `express-session`/Redis sessions, HttpOnly cookies, session regeneration, CSRF validation, auth-version revocation, and focused unauthorized/CSRF unit tests exist. Runtime service verification and broader Supertest/IDOR coverage remain outstanding. |
| Contact verification and account recovery | PARTIALLY IMPLEMENTED | One-use expiring hashed verification/recovery tokens, phone OTP attempt limits, rate limits, enumeration protection, and frontend flows exist. Resend/Twilio credentials and live delivery are unverified; SMS is disabled by default. |
| Role and resource authorization | PARTIALLY IMPLEMENTED | Nest guards enforce local database roles on owner/admin routes, and owner property queries scope by owner profile. There is no production identity source or automated broad authorization suite. |

## Marketplace, discovery and media

| Requirement | Status | Evidence and gap |
|---|---|---|
| Owner profiles and verification | PARTIALLY IMPLEMENTED | Owners can edit pending profile business names with audit history; finalized verified details are locked. Account contact verification exists. KYC evidence and production onboarding remain absent. |
| Property lifecycle | PARTIALLY IMPLEMENTED | [`properties.controller.ts`](../backend/src/properties/properties.controller.ts) supports owner list/create/update/submit/withdrawal and admin approve/reject. Structured policies and check-in/out rules are implemented; property types and verification evidence are absent. |
| Room types | PARTIALLY IMPLEMENTED | Owners can add/edit/reactivate/soft-deactivate room types with bed configuration and amenities; historical booking lines remain linked. Room-specific image support and date-specific rate plans are absent. |
| Cloudinary media | PARTIALLY IMPLEMENTED | Property uploads validate MIME/signatures/size, check ownership, and persist provider references. Owner-authorized image ordering and deletion are implemented. Provider calls are unverified without credentials; room images and orphan-cleanup retries remain absent. |
| Search filters and sorting | PARTIALLY IMPLEMENTED | [`property.schemas.ts`](../backend/src/properties/property.schemas.ts), `PropertiesService.search`, and the results form now support city, dates, guests, rooms, availability, nightly price bounds, amenity matching, price sorting, and pagination. Property type is not represented in the schema. |
| Public details and transparent pricing | PARTIALLY IMPLEMENTED | Public detail pages include structured check-in/out, house rules, room bed setup, room amenities, owner-entered cancellation tiers, and nightly room subtotals. Booking snapshots preserve room/policy values. A server quote endpoint and approved tax/fee configuration do not exist; tax treatment remains undecided. |

## Booking, inventory and finance

| Requirement | Status | Evidence and gap |
|---|---|---|
| Instant booking | PARTIALLY IMPLEMENTED | [`BookingsService`](../backend/src/bookings/bookings.service.ts) validates dates/capacity, takes a PostgreSQL serializable transaction and conditional inventory updates, uses idempotency keys and expiring holds, and snapshots the commission. Razorpay verification/webhooks confirm only with valid inventory. |
| Owner-approval booking | BLOCKED | The schema has `OWNER_APPROVAL`/`PENDING_OWNER_APPROVAL`, but booking creation explicitly rejects owner-approval checkout. Approval deadline, inventory retention and Razorpay authorize/capture/void/refund policy remain open in the confirmed decisions. |
| Cancellation and refunds | BLOCKED | Only unpaid `PAYMENT_PENDING` bookings can be cancelled. Refund records/statuses exist in Prisma, but there is no refund API/provider operation or policy. Cancellation eligibility, partial refunds and provider operations are unresolved. |
| Inventory concurrency and expiry | PARTIALLY IMPLEMENTED | Atomic conditional updates, serializable retries and a BullMQ expiry worker exist. [`bookings.integration.test.ts`](../backend/src/bookings/bookings.integration.test.ts) tests competing reservations against PostgreSQL, but local PostgreSQL/Docker is unavailable; run the dedicated test in CI or an isolated `_test` database. |
| Razorpay | PARTIALLY IMPLEMENTED | Test-mode order creation, checkout signature/provider verification, raw-body HMAC webhooks, event-ID dedupe, reconciliation and late-capture review exist in [`payments.service.ts`](../backend/src/payments/payments.service.ts). No actual external Razorpay delivery was verified; refunds and production credentials are intentionally unavailable. |
| Commission rules | PARTIALLY IMPLEMENTED | Admin-only `GET/POST /api/v1/admin/commissions/rules` and `PATCH /api/v1/admin/commissions/rules/:id/deactivate` now list, version, schedule and deactivate rules. Writes use idempotency keys, serializable transactions and audit records; booking-time snapshots remain separate. Tests cover rule replacement, replay, conflict and deactivation. Tax, settlement and final commercial terms remain open. |
| Notifications and email | PARTIALLY IMPLEMENTED | Checkout, confirmation, unpaid cancellation, and hold-expiry events create idempotent recipient-scoped PostgreSQL notifications. The BullMQ worker dispatches retryable Resend deliveries with persisted delivery state; authenticated in-app list/read APIs and UI are wired. Redis runtime and Resend delivery were not exercised locally. Owner-approval/refund events remain blocked with those workflows. |

## Support, frontend and testing

| Requirement | Status | Evidence and gap |
|---|---|---|
| Support tickets | PARTIALLY IMPLEMENTED | Guest/owner can create tickets and read/reply only to their own conversations; Admin/Support can read threads, reply and change status. A forward-only migration backfills existing opening messages. Status/message writes and audits are transactional; resolved tickets reopen on requester reply and closed tickets reject replies. Assignment, notifications and owner-resource linking remain absent. |
| Frontend guest flow | PARTIALLY IMPLEMENTED | Search, public room/policy details, instant booking/checkout, booking history, favourites, account authentication/recovery, notifications, and support threads are wired. A tax/fee quote and refund status are absent; complete browser journey verification remains outstanding. |
| Frontend owner/admin flow | PARTIALLY IMPLEMENTED | Owner profile editing while pending, property and policy editors, room editing/availability, image ordering/removal, admin review, commission controls, and support replies are wired. Owner-approval actions, room images, KYC, and financial workflows remain absent. |
| Automated testing | PARTIALLY IMPLEMENTED | Current verification passes 71 backend tests and 6 frontend tests; one PostgreSQL booking concurrency test is skipped without `RUN_DB_INTEGRATION=true` and an isolated test database. Commission, search-schema, support-service, authentication, notification, and HTTP authorization tests cover selected rules, ownership, recovery/security, idempotency, recipient scoping, and role gates. Broad endpoint coverage and browser workflow tests remain outstanding. |
| Security review/testing | PARTIALLY IMPLEMENTED | Global rate limiting, Helmet, CORS, Zod validation, role guards, ownership checks, image validation, webhook signature verification, Redis session configuration, CSRF checks, auth-version revocation, and focused unauthorized/CSRF/recipient-scope plus HTTP role-gate tests exist. Runtime infrastructure verification and broad API-level IDOR/privilege tests remain outstanding. |

## Existing API surface

- Public: `GET /api/v1/properties`, `GET /api/v1/properties/:idOrSlug`, health endpoints.
- Local identity: `GET /api/v1/auth/dev-users` (disabled outside local development).
- Owner: `/api/v1/owners/apply`, `/api/v1/owners/me`, `/api/v1/owner/properties` (list/create/update/submit/withdraw, room management, property image management and inventory update), `/api/v1/bookings/owner` (read only).
- Admin/Support: owner review, property pending/approve/reject, support ticket thread/status operations, and audited support replies.
- Admin commission management: list versions, create a version with an idempotency key, and deactivate a rule; every mutation writes audit history.
- Guest: booking create/list/detail/cancel, favourites, support create/list/reply, recipient-scoped notifications, Razorpay order/verify/reconcile.
- Provider: `POST /api/v1/webhooks/razorpay`.

## Environment evidence and safe boundaries

- Docker Compose is installed and its configuration validates, but no PostgreSQL/Redis listeners are active. The local database integration test therefore remains skipped.
- No production authentication, email/SMS, Cloudinary, Razorpay Live, tax, KYC, payout, owner-approval capture/refund or cancellation rules are configured. These remain blockers; this audit does not invent them.
- Do not use `prisma migrate reset`, drop tables/volumes, or apply test cleanup to a development database. Use forward-only migrations and a database explicitly named `_test` or `-test` for destructive integration fixtures.
