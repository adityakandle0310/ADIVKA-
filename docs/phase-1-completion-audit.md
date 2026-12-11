# ADIVKA Phase 1 Completion Audit

**Audit date:** 2026-12-11 | **Baseline commit:** `c67a487` (`main`) | **Completion branch:** `codex/phase-1-completion`
**Scope:** Baseline repository plus the implementation currently on the completion branch.

This audit checks working behavior and evidence, not merely the presence of a model or screen. “Complete” means implemented in this repository; it does not imply an external provider or local infrastructure was exercised. Provider, business-policy, and environment blockers are called out separately.

## Repository and development foundation

| Requirement | Status | Evidence and gap |
|---|---|---|
| Approved stack and workspace | COMPLETE | Root [`package.json`](../package.json), `pnpm-workspace.yaml`, `frontend/`, and `backend/` use Next.js/React, NestJS, Prisma/PostgreSQL, Redis/BullMQ and TypeScript. |
| Type checking, linting, environment validation | PARTIALLY IMPLEMENTED | Workspace scripts, ESLint and Zod environment validation exist. No formatter or formatting-check script is configured. |
| Local PostgreSQL/Redis Compose services | PARTIALLY IMPLEMENTED | [`docker-compose.yml`](../docker-compose.yml) defines health checks, restart behavior and persistent named volumes. `docker compose config --quiet` passes. PostgreSQL and Redis are not running locally, so service readiness and database integration are unverified here. |
| CI | COMPLETE | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) installs dependencies, deploys migrations and seeds a disposable PostgreSQL database, then runs lint, typecheck, tests and builds. The remote workflow result for this branch was not verified from this environment. |
| Reproducible staging deployment | NOT IMPLEMENTED | Local setup is documented in [`README.md`](../README.md); no staging deployment configuration, deployed environment, smoke test or recovery evidence exists. |

## Authentication, accounts and authorization

| Requirement | Status | Evidence and gap |
|---|---|---|
| Registration, login, logout, current user | NOT IMPLEMENTED | [`auth.controller.ts`](../backend/src/auth/auth.controller.ts) only exposes local development identities. There are no account credentials, login/logout or current-user endpoints. |
| Secure sessions, CSRF and revocation | NOT IMPLEMENTED | [`authentication.guard.ts`](../backend/src/auth/authentication.guard.ts) trusts `x-dev-user-id` outside production when development auth is enabled. The frontend persists the selected local identity in `localStorage` in [`identity.tsx`](../frontend/src/lib/identity.tsx). Production auth intentionally returns unavailable. |
| Contact verification and account recovery | NOT IMPLEMENTED | No verification, recovery-token, OTP, email-provider or session tables/flows exist. Email/SMS provider choice remains open in [`design/architecture.md`](../design/architecture.md) and [`docs/00-Confirmed-Business-Decisions.md`](00-Confirmed-Business-Decisions.md). |
| Role and resource authorization | PARTIALLY IMPLEMENTED | Nest guards enforce local database roles on owner/admin routes, and owner property queries scope by owner profile. There is no production identity source or automated broad authorization suite. |

## Marketplace, discovery and media

| Requirement | Status | Evidence and gap |
|---|---|---|
| Owner profiles and verification | PARTIALLY IMPLEMENTED | [`owners.controller.ts`](../backend/src/owners/owners.controller.ts) supports applying, viewing own profile and admin review. Contact verification, profile editing, KYC evidence and production onboarding are absent. |
| Property lifecycle | PARTIALLY IMPLEMENTED | [`properties.controller.ts`](../backend/src/properties/properties.controller.ts) supports owner list/create/update/submit and admin approve/reject. Unpublish/withdrawal, structured policies, check-in/out rules, property types and verification evidence are absent. |
| Room types | PARTIALLY IMPLEMENTED | Owners can add room types and inventory. Edit, deactivate, bed configuration, room amenities/policies and date-specific rate plans are absent. |
| Cloudinary media | PARTIALLY IMPLEMENTED | [`cloudinary.service.ts`](../backend/src/cloudinary/cloudinary.service.ts) and `image-validation.ts` support authenticated property image upload, MIME/signature and 8 MB checks, Cloudinary persistence and orphan cleanup. Provider calls are unavailable without credentials; room images, reorder and owner-authorized deletion are absent. |
| Search filters and sorting | PARTIALLY IMPLEMENTED | [`property.schemas.ts`](../backend/src/properties/property.schemas.ts), `PropertiesService.search`, and the results form now support city, dates, guests, rooms, availability, nightly price bounds, amenity matching, price sorting, and pagination. Property type is not represented in the schema. |
| Public details and transparent pricing | PARTIALLY IMPLEMENTED | Public listing/detail endpoints return approved properties, images, room capacity, amenities, nightly base price and date availability. No configured taxes/fees, cancellation policy, property/room policy snapshot or booking quote endpoint exists. Tax behavior must remain undecided until reviewed. |

## Booking, inventory and finance

| Requirement | Status | Evidence and gap |
|---|---|---|
| Instant booking | PARTIALLY IMPLEMENTED | [`BookingsService`](../backend/src/bookings/bookings.service.ts) validates dates/capacity, takes a PostgreSQL serializable transaction and conditional inventory updates, uses idempotency keys and expiring holds, and snapshots the commission. Razorpay verification/webhooks confirm only with valid inventory. |
| Owner-approval booking | BLOCKED | The schema has `OWNER_APPROVAL`/`PENDING_OWNER_APPROVAL`, but booking creation explicitly rejects owner-approval checkout. Approval deadline, inventory retention and Razorpay authorize/capture/void/refund policy remain open in the confirmed decisions. |
| Cancellation and refunds | BLOCKED | Only unpaid `PAYMENT_PENDING` bookings can be cancelled. Refund records/statuses exist in Prisma, but there is no refund API/provider operation or policy. Cancellation eligibility, partial refunds and provider operations are unresolved. |
| Inventory concurrency and expiry | PARTIALLY IMPLEMENTED | Atomic conditional updates, serializable retries and a BullMQ expiry worker exist. [`bookings.integration.test.ts`](../backend/src/bookings/bookings.integration.test.ts) tests competing reservations against PostgreSQL, but local PostgreSQL/Docker is unavailable; run the dedicated test in CI or an isolated `_test` database. |
| Razorpay | PARTIALLY IMPLEMENTED | Test-mode order creation, checkout signature/provider verification, raw-body HMAC webhooks, event-ID dedupe, reconciliation and late-capture review exist in [`payments.service.ts`](../backend/src/payments/payments.service.ts). No actual external Razorpay delivery was verified; refunds and production credentials are intentionally unavailable. |
| Commission rules | PARTIALLY IMPLEMENTED | Admin-only `GET/POST /api/v1/admin/commissions/rules` and `PATCH /api/v1/admin/commissions/rules/:id/deactivate` now list, version, schedule and deactivate rules. Writes use idempotency keys, serializable transactions and audit records; booking-time snapshots remain separate. Tests cover rule replacement, replay, conflict and deactivation. Tax, settlement and final commercial terms remain open. |
| Notifications and email | NOT IMPLEMENTED | A notification model exists, but [`worker.ts`](../backend/src/worker.ts) only expires inventory holds. No notification producers, retryable delivery jobs, email adapter or delivery status workflow exists. Provider choice remains open. |

## Support, frontend and testing

| Requirement | Status | Evidence and gap |
|---|---|---|
| Support tickets | PARTIALLY IMPLEMENTED | Guest/owner can create tickets and read/reply only to their own conversations; Admin/Support can read threads, reply and change status. A forward-only migration backfills existing opening messages. Status/message writes and audits are transactional; resolved tickets reopen on requester reply and closed tickets reject replies. Assignment, notifications and owner-resource linking remain absent. |
| Frontend guest flow | PARTIALLY IMPLEMENTED | Search with nightly price/amenity filters and price sorting, property detail, local identity selection, instant booking/checkout, booking history, favourites and ticket submission are wired. Account/auth, policy/pricing transparency, refund status and ticket replies are absent. |
| Frontend owner/admin flow | PARTIALLY IMPLEMENTED | Owner application, listing creation/review, room creation, inventory, owner booking read-only view and admin owner/property review are wired. Admins can configure commission versions and reply in support threads; owners can reply to their own tickets. Approval actions, policy/media management and other financial workflows are absent. |
| Automated testing | PARTIALLY IMPLEMENTED | `pnpm test` passes 40 backend tests and 6 frontend tests; one PostgreSQL booking concurrency test is skipped without `RUN_DB_INTEGRATION=true` and an isolated test database. Commission, search-schema and support-service tests cover selected rule, filter, ownership, reopen and audit cases. No broad Supertest authorization suite, browser workflow suite, refund/notification tests or security scanner workflow exists. |
| Security review/testing | PARTIALLY IMPLEMENTED | Global rate limiting, Helmet, CORS, Zod validation, role guards, ownership checks, image validation and webhook signature verification exist. Session security, CSRF, account abuse controls and broad IDOR/privilege tests are absent. |

## Existing API surface

- Public: `GET /api/v1/properties`, `GET /api/v1/properties/:idOrSlug`, health endpoints.
- Local identity: `GET /api/v1/auth/dev-users` (disabled outside local development).
- Owner: `/api/v1/owners/apply`, `/api/v1/owners/me`, `/api/v1/owner/properties` (list/create/update/submit, room create, property image upload and inventory update), `/api/v1/bookings/owner` (read only).
- Admin/Support: owner review, property pending/approve/reject, support ticket thread/status operations, and audited support replies.
- Admin commission management: list versions, create a version with an idempotency key, and deactivate a rule; every mutation writes audit history.
- Guest: booking create/list/detail/cancel, favourites, support create/list/reply, Razorpay order/verify/reconcile.
- Provider: `POST /api/v1/webhooks/razorpay`.

## Environment evidence and safe boundaries

- Docker Compose is installed and its configuration validates, but no PostgreSQL/Redis listeners are active. The local database integration test therefore remains skipped.
- No production authentication, email/SMS, Cloudinary, Razorpay Live, tax, KYC, payout, owner-approval capture/refund or cancellation rules are configured. These remain blockers; this audit does not invent them.
- Do not use `prisma migrate reset`, drop tables/volumes, or apply test cleanup to a development database. Use forward-only migrations and a database explicitly named `_test` or `-test` for destructive integration fixtures.
