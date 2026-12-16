# ADIVKA Phase 1 Completion Audit

**Audit date:** 2026-12-16 | **Current HEAD:** `e536365` | **Completion branch:** `codex/phase-1-completion`
**Scope:** Existing repository plus the current uncommitted continuation changes and local runtime verification.

This audit checks working behavior and evidence, not merely the presence of a model or screen. “Complete” means implemented in this repository; it does not imply an external provider or local infrastructure was exercised. Provider, business-policy, and environment blockers are called out separately.

## Repository and development foundation

| Requirement | Status | Evidence and gap |
|---|---|---|
| Approved stack and workspace | COMPLETE | Root [`package.json`](../package.json), `pnpm-workspace.yaml`, `frontend/`, and `backend/` use Next.js/React, NestJS, Prisma/PostgreSQL, Redis/BullMQ and TypeScript. |
| Type checking, linting, environment validation | COMPLETE | Workspace scripts, ESLint, Prettier, `format`/`format:check`, CI formatting check, and Zod environment validation are configured. Current backend/frontend checks pass. |
| Local PostgreSQL/Redis Compose services | COMPLETE FOR LOCAL DEVELOPMENT | [`docker-compose.yml`](../docker-compose.yml) defines health checks, restart behavior and persistent named volumes. Both services are running and healthy; PostgreSQL accepts connections, Redis returns `PONG`, and the API readiness check passed against `adivka_test`. |
| CI | COMPLETE | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) installs dependencies, deploys migrations and seeds a disposable PostgreSQL database, then runs lint, typecheck, tests and builds. The remote workflow result for this branch was not verified from this environment. |
| Reproducible staging deployment | NOT IMPLEMENTED | Setup and migration steps are documented; `pnpm staging:smoke` now checks configured API/web health with read-only GETs. No staging host, deployment configuration, credentials, deployed environment or recovery evidence exists. |

## Authentication, accounts and authorization

| Requirement | Status | Evidence and gap |
|---|---|---|
| Registration, login, logout, current user | PARTIALLY IMPLEMENTED | Email/password account flows and server-validated identity are implemented. Database migrations and production Redis sessions were not exercised because local PostgreSQL/Redis are stopped. |
| Secure sessions, CSRF and revocation | PARTIALLY IMPLEMENTED | `express-session`/Redis sessions, HttpOnly cookies, session regeneration, CSRF validation, auth-version revocation, and HTTP/session/CSRF tests exist. Redis runtime verification and broader resource-level IDOR coverage remain outstanding. |
| Contact verification and account recovery | PARTIALLY IMPLEMENTED | One-use expiring hashed verification/recovery tokens, phone OTP attempt limits, rate limits, enumeration protection, and frontend flows exist. Resend/Twilio credentials and live delivery are unverified; SMS is disabled by default. |
| Role and resource authorization | PARTIALLY IMPLEMENTED | Nest guards enforce database roles on owner/admin routes, and owner/property queries scope by authenticated owner. HTTP tests cover unauthenticated requests, invalid identities, role gates, and cross-account notification reads; broader resource-level coverage remains outstanding. |

## Marketplace, discovery and media

| Requirement | Status | Evidence and gap |
|---|---|---|
| Owner profiles and verification | PARTIALLY IMPLEMENTED | Owners can edit eligible profiles, view review history, and resubmit `REJECTED` or `NEEDS_INFORMATION` applications through a conditional transactional endpoint. Admin verification history and audits are retained. Document-based KYC is explicitly Phase 2 and remains a production gate after requirements are validated. |
| Property lifecycle and categories | PARTIALLY IMPLEMENTED | [`properties.controller.ts`](../backend/src/properties/properties.controller.ts) supports owner list/create/update/submit/withdrawal and admin approve/reject. Category validation, persistence and search filtering support exactly seven approved categories. Legacy null categories are preserved. Document-based KYC is not a Phase 1 workflow. |
| Room types | PARTIALLY IMPLEMENTED | Owners can add/edit/reactivate/soft-deactivate room types with bed configuration and amenities; historical booking lines remain linked. Room-specific image support and date-specific rate plans are absent. |
| Cloudinary media | PARTIALLY IMPLEMENTED | Property uploads validate MIME/signatures/size, check ownership, and persist provider references. Owner-authorized image ordering and deletion are implemented. Provider calls are unverified without credentials; room images and orphan-cleanup retries remain absent. |
| Search filters and sorting | PARTIALLY IMPLEMENTED | [`property.schemas.ts`](../backend/src/properties/property.schemas.ts), `PropertiesService.search`, and the results form support city, dates, guests, rooms, availability, nightly price bounds, amenity matching, seven approved categories, price sorting, and pagination. Rating/distance search and broader ranking remain outside the current implementation. |
| Public details and transparent pricing | PARTIALLY IMPLEMENTED | Public detail pages include structured check-in/out, house rules, room bed setup, room amenities, owner-entered cancellation tiers, and nightly room subtotals. Booking snapshots preserve room/policy values. A server quote endpoint and approved tax/fee configuration do not exist; tax treatment remains undecided. |

## Booking, inventory and finance

| Requirement | Status | Evidence and gap |
|---|---|---|
| Instant booking | PARTIALLY IMPLEMENTED | [`BookingsService`](../backend/src/bookings/bookings.service.ts) validates dates/capacity, takes a PostgreSQL serializable transaction and conditional inventory updates, uses idempotency keys and expiring holds, and snapshots the commission. Razorpay verification/webhooks confirm only with valid inventory. |
| Owner-approval booking | IMPLEMENTED; LOCALLY VERIFIED | [`BookingsService`](../backend/src/bookings/bookings.service.ts) creates a two-hour inventory hold without a payment record, enforces owner/admin approve/reject actions, and starts a 15-minute payment deadline after approval. The expiry worker releases inventory transactionally and idempotently. Verified Razorpay capture is required to confirm; late authorization/capture goes to review. Unit and isolated PostgreSQL tests cover lifecycle, retries, rejection, deadlines and last-room concurrency. Authenticated browser E2E and external Razorpay delivery remain unverified. |
| Admin payment review and refunds | PARTIALLY IMPLEMENTED | Admin-only paginated payment review, provider reconciliation, full/partial Razorpay refund initiation, provider refund IDs, idempotency, transactional balance reservation with bounded serialization retries, signed refund webhooks, manual status reconciliation, audit history, and guest notifications are implemented. Unit and HTTP tests use mocked provider state; the refund balance concurrency case passed against local `adivka_test`. Migration `20261217120000_payment_review_refunds` is applied only to `adivka_test`. Automatic refunds on cancellation, approved cancellation/refund policy, and production/staging provider operation remain open. |
| Inventory concurrency and expiry | PARTIALLY IMPLEMENTED | Atomic conditional updates, serializable retries and a BullMQ expiry worker exist. [`bookings.integration.test.ts`](../backend/src/bookings/bookings.integration.test.ts) passed competing-reservation and exhausted-inventory checks against `adivka_test`; test rows and active holds were absent after the suite. |
| Razorpay | PARTIALLY IMPLEMENTED | Test-mode order creation, checkout signature/provider verification, raw-body HMAC webhooks, event-ID dedupe, reconciliation, late-capture review, and admin refund operations exist in [`payments.service.ts`](../backend/src/payments/payments.service.ts). Provider operations were mocked for this continuation; no external call, real payment, live refund, or production credential use was made. |
| Commission rules | PARTIALLY IMPLEMENTED | Admin-only `GET/POST /api/v1/admin/commissions/rules` and `PATCH /api/v1/admin/commissions/rules/:id/deactivate` now list, version, schedule and deactivate rules. Writes use idempotency keys, serializable transactions and audit records; booking-time snapshots remain separate. Tests cover rule replacement, replay, conflict and deactivation. Tax, settlement and final commercial terms remain open. |
| Notifications and email | PARTIALLY IMPLEMENTED | Booking, payment, owner-approval and refund events persist guest-facing notifications. Delivery uses atomic worker claims with fencing tokens, bounded retries, recorded stale recovery, a 60-second Resend request timeout, stable idempotency keys, and an automatic retry stop before Resend's 24-hour key retention expires. A provider-accepted/local-write failure remains an ambiguous outcome, not exactly-once delivery. Local notification records remain available when email is skipped or fails. Unit tests use mocked Resend; live delivery and staging remain unverified. |

## Support, frontend and testing

| Requirement | Status | Evidence and gap |
|---|---|---|
| Support tickets | PARTIALLY IMPLEMENTED | Guest/owner can create tickets and read/reply only to their own conversations; Admin/Support can read threads, reply and change status. A forward-only migration backfills existing opening messages. Status/message writes and audits are transactional; resolved tickets reopen on requester reply and closed tickets reject replies. Assignment, notifications and owner-resource linking remain absent. |
| Frontend guest flow | PARTIALLY IMPLEMENTED | Search/category filters, public room/policy details, instant booking/checkout, owner-approval pending/payment/outcome views, booking history, favourites, account authentication/recovery, notifications, and support threads are wired. Refund notifications are visible in the account notification center; refund details are not shown on guest booking detail. A tax/fee quote and authenticated browser journey verification remain outstanding. |
| Frontend owner/admin flow | PARTIALLY IMPLEMENTED | Owner profile/property/room/inventory/media editors, owner-approval request listing/countdowns/approve/reject actions, admin owner/property/support review, commission controls, and admin payment/refund queue, detail, review, initiation, history, and reconciliation are wired. Room images, KYC, payouts, and settlement remain incomplete. |
| Automated testing | PARTIALLY IMPLEMENTED | Backend has 220 passing tests in the default run; six guarded PostgreSQL integration cases are skipped by default. All five booking/inventory integration cases and the refund balance concurrency case passed sequentially against `adivka_test`. Frontend has 10 passing tests. Session/authentication, payment/refund, owner verification, cross-owner property/media, notification, category, owner-approval and role-gate tests cover selected paths. Authenticated browser end-to-end coverage remains absent. |
| Security review/testing | PARTIALLY IMPLEMENTED | Global rate limiting, Helmet, CORS, Zod validation, role guards, ownership checks, image validation, webhook signature verification, Redis session configuration, CSRF checks, auth-version revocation, and HTTP unauthorized/role/cross-account tests exist. Local PostgreSQL/Redis readiness is verified; broader API-level IDOR/privilege tests and staging evidence remain outstanding. |

## Existing API surface

- Public: `GET /api/v1/properties`, `GET /api/v1/properties/:idOrSlug`, health endpoints.
- Local identity: `GET /api/v1/auth/dev-users` (disabled outside local development).
- Owner: `/api/v1/owners/apply`, `/api/v1/owners/me`, `/api/v1/owners/me/resubmit`, `/api/v1/owner/properties` (list/create/update/submit/withdraw, room management, property image management and inventory update), `/api/v1/bookings/owner`, and owner/admin `POST /api/v1/bookings/:id/approve` and `/reject`.
- Admin/Support: owner review, property pending/approve/reject, support ticket thread/status operations, and audited support replies.
- Admin commission management: list versions, create a version with an idempotency key, and deactivate a rule; every mutation writes audit history.
- Guest: booking create/list/detail/cancel, favourites, support create/list/reply, recipient-scoped notifications, Razorpay order/verify/reconcile.
- Provider: `POST /api/v1/webhooks/razorpay`.

## Environment evidence and safe boundaries

- `docker compose config --quiet` passes; PostgreSQL and Redis containers are healthy and existing named volumes were preserved. Applied forward migrations `20261216120000_owner_approval_and_property_categories` and `20261217120000_payment_review_refunds` to `adivka_test` only; Prisma reports eight migrations and an up-to-date schema. The pre-existing labeled development seed was unchanged. All six integration cases passed against `adivka_test` when run separately and clean their fixtures. No writes were made to `adivka`.
- Razorpay test-mode keys are present locally; secret values were not printed and no provider call was made. Resend/email, Cloudinary and Maps configuration are absent. No deployed staging environment was contacted.
- Owner-approval timing and category values are now explicitly approved and implemented. Cancellation/refund, tax/fee, settlement, payout, staging and production-provider decisions remain open.
- Document-based KYC submission/provider integration is Phase 2 and remains a production readiness dependency if required after business/legal/provider review.
- Only the forward migrations listed above were deployed, and only to `adivka_test`; no seed, reset, volume deletion or development-database write was performed. Integration fixtures use unique keys and restore touched inventory.
