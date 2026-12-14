# ADIVKA Implementation Progress

## Current branch

`codex/phase-1-completion` (based on `c67a487`, the inspected `main` commit at task start).

## Recorded milestones

- `cf4f6d8` — `feat: implement ADIVKA marketplace foundation`
- `ec3871c` — `ci: run quality checks on all branches`

## Implemented

- Pinned pnpm workspace with the existing `frontend/` and `backend/` folders, environment examples, local PostgreSQL 16 and Redis 7 Compose services, and GitHub Actions quality checks.
- NestJS API foundation with environment validation, API prefix, Swagger, CORS, Helmet, throttling, structured request logs, consistent exception handling, Prisma integration, and liveness/readiness endpoints.
- Provider-neutral development identity loading, database-backed roles, guest/owner/admin/support guards, ownership checks, and audit records. Production authentication remains unavailable until a provider is approved.
- Prisma domain schema and generated initial PostgreSQL migration for users/owners, properties/images, rooms, daily inventory, holds, bookings/history, payments/webhook events, refunds, commission snapshots, favourites, notifications, support, and audit records.
- Local-only seed identities, a clearly labeled sample property/room, inventory, and zero-rate demo commission rule.
- Property search/detail and owner property, room, inventory, submission, admin review, and server-side image upload APIs. Image uploads enforce property ownership, JPEG/PNG/WebP signatures, an 8 MB maximum, and a 20 image limit; Cloudinary credentials remain optional.
- Public search supports city/date/capacity/availability, nightly price bounds, amenity matching, and price sorting.
- Serializable, idempotent booking holds, inventory expiration worker, provider-backed Razorpay sandbox orders, checkout signature verification, raw-body webhook verification and dedupe, and server-authoritative captured-payment confirmation.
- Razorpay checkout failure reconciliation that fetches the provider payment before persisting failure/authorization/capture state. Failed retries reuse the booking's existing order; a provider-confirmed capture arriving after cancellation/expiry goes to review.
- Next.js guest discovery/detail, local identity selection, Razorpay checkout handoff, booking history/details, favourites, and threaded support conversations; owner workspace; admin property/owner review and support replies.
- Admin commission-rule screen and API: effective-dated versions, idempotent creation, overlap protection, audited deactivation and unchanged booking snapshots.
- Setup, environment, security boundary, and known limitation documentation.

## Verification run in this environment

- `pnpm db:generate` and `pnpm db:validate` — passed.
- `pnpm lint`, `pnpm typecheck` and `pnpm build` — passed for backend and frontend.
- `pnpm test` — passed: backend 40 tests, frontend 6 tests; one PostgreSQL integration test is skipped because PostgreSQL is not running locally. Set `RUN_DB_INTEGRATION=true` only with a dedicated database named with `_test` or `-test`.
- `docker compose config --quiet` — passed. Docker Compose is installed, but PostgreSQL and Redis are not running locally.
- `pnpm dev` — NestJS reported successful startup and mapped the API routes; Next.js reported ready. The follow-up HTTP probes to loopback timed out in this sandbox, so the request-level smoke check is inconclusive.
- No real external Razorpay webhook delivery was verified as part of this change. Automated signed-payload tests do not prove external delivery. Follow [docs/13-Razorpay-Test-Mode.md](13-Razorpay-Test-Mode.md) to verify an actual Dashboard delivery through a current tunnel URL.
- Migration deployment, database seed, Redis readiness, worker execution, and the PostgreSQL concurrency test were not run because neither PostgreSQL nor Redis is listening locally. CI configures a dedicated disposable PostgreSQL database for these checks.
- The reported PostgreSQL `client.query()` deprecation is emitted inside the installed `pg` client when it queues another query on a client that is already executing one. The audited repository contains no parallel queries within its interactive booking/payment transactions; its remaining `Promise.all` calls are root-client reads outside transactions. This local environment did not reproduce the warning with PostgreSQL, so an originating runtime stack trace is still needed to attribute the exact application call site. The warning was not suppressed.

## Deliberately gated or incomplete

- Production authentication/session provider and registration/login.
- SMS OTP provider and delivery.
- Owner-approval booking transitions and their payment authorization/capture/release/refund policy.
- Paid booking cancellation, refund execution, owner payouts, and approved tax/settlement terms.
- Cloudinary upload execution until credentials are configured.
- Full user management, financial/admin reporting, audit viewer, notifications delivery, and support automation.
- Production hosting/deployment and operational monitoring integration.

## 2026-12-13 continuation

- Added repository-wide Prettier configuration, `format`/`format:check`, ESLint compatibility, CI format checking, and documented commands in commit `6165ef5` (`chore: configure consistent formatting`).
- Added email/password registration, login/logout, Redis-backed server sessions, Argon2id password hashes, session revocation, CSRF checks, email verification, optional phone OTP, account recovery, and account security/recovery pages. Resend is the email adapter; Twilio remains disabled unless explicitly configured. See [the authentication decision record](decisions/2026-12-13-authentication-and-email.md).
- Added focused unauthorized-identity and CSRF tests. Latest verification: backend 49 passed / 1 skipped; frontend 6 passed; backend and frontend type checks, ESLint, Prettier check, Prisma validation, and both production builds passed. The PostgreSQL integration test remains skipped because the local database is unavailable.
- Docker Desktop startup was attempted. Its CLI cannot connect to `desktop-linux`; the Windows registry lookup is inaccessible and the expected `Docker Desktop.exe` path is absent. PostgreSQL and Redis are still stopped; no volume or database was removed.
- `pnpm install --frozen-lockfile --offline` confirmed the lockfile needs no resolution, but pnpm could not complete its supply-chain policy check because the offline metadata mirror lacks `@next/env`. No lockfile was regenerated by that failed check.
- Production authentication code is implemented, but provider credential configuration and a live PostgreSQL/Redis migration/session verification remain outstanding. Owner approval/refunds, notification jobs, staging, and other marketplace blockers remain open.

## Owner management continuation — 2026-12-13

- Added owner business-name editing for unfinalized profiles with audit history; finalized verified profile details remain locked.
- Added room bed configuration and amenities, room detail editing, soft deactivation/reactivation, property withdrawal, and owner/resource-bound checks. Deactivation preserves historical booking references.
- Added structured property check-in/out and house-rule fields, owner-entered cancellation tiers, public display, and booking/room policy snapshots. Publication requires policies and active inventory-bearing room types.
- Added property image ordering and authorized Cloudinary deletion. External media operations remain unverified without Cloudinary credentials.
- Added tests for profile updates, cross-owner room/image access, safe deactivation, listing prerequisites, and policy validation. Latest backend tests: 60 passed and one PostgreSQL integration test skipped; frontend: 6 passed. Type checks, lint, format, Prisma validation, and backend/frontend builds passed for the implementation.
- Added forward-only migration `20261213160000_owner_profiles_rooms_policies`. It has not been executed because PostgreSQL is stopped locally.
- Owner-approval listings remain unpublished pending approved payment authorization and refund rules. Tax and fee calculations remain blocked pending explicit approved rates and treatment.

## Booking notifications continuation — 2026-12-13

- Added transactional, idempotent guest/owner notifications for checkout start, captured-payment confirmation, unpaid cancellation, and hold expiry.
- Extended BullMQ with a pending-notification dispatcher and retryable Resend delivery. Delivery status and attempts are persisted; provider idempotency keys protect retries after ambiguous outcomes.
- Added authenticated recipient-scoped notification listing/read APIs and an account notifications page.
- Added forward-only migration `20261213170000_booking_notifications`; it has not been executed because PostgreSQL is stopped locally.
- Added notification template, event-idempotency, cross-account read, and HTTP authorization tests. Current verification after this slice: backend 74 passed / 1 PostgreSQL integration skipped; frontend 6 passed. Worker runtime and Resend delivery were not exercised because Redis was stopped and no provider credentials were configured.
- Owner-approval and refund notifications remain incomplete while those financial flows are blocked by unresolved policy decisions.

## Owner resubmission and readiness continuation — 2026-12-14

- Implemented owner resubmission for `REJECTED` and `NEEDS_INFORMATION` profiles through `POST /api/v1/owners/me/resubmit`. A conditional update prevents duplicate concurrent reopening, resets the current status/note/timestamp, adds a new pending verification record, preserves prior review history, and writes an audit event. Pending and approved applications cannot resubmit.
- Added owner UI for resubmission and a verification-history timeline, plus service and HTTP authorization tests. The focused tests pass: 11 tests.
- Reviewed the approved requirements: property-type filtering is required, but no supported property type vocabulary exists. It is recorded as a product taxonomy decision rather than adding guessed categories.
- Clarified that administrative owner review is Phase 1, while document-based KYC collection/provider integration is Phase 2 and a production gate if validated requirements require it.
- Added `pnpm staging:smoke`, a read-only API liveness/readiness and web homepage check. It passed against a local HTTP test server; no deployed staging host was contacted.
- Current complete local verification: backend 169 passed / 2 PostgreSQL integration tests skipped; frontend 6 passed; backend and frontend typecheck/lint/build pass; Prisma client generation/validation and configured root formatting check pass; `docker compose config --quiet` passes. Docker Desktop is stopped and PostgreSQL/Redis/API/web/worker listeners are absent, so database migrations/seeds and service/runtime checks were not run.

## Remaining gates

Keep owner-approval bookings, paid cancellation/refunds and related notifications disabled until payment authorization/capture, inventory retention, deadlines, refund handling and cancellation policies are approved. Resolve the property-type vocabulary. Select/provision staging infrastructure and configure provider credentials before live session, email/SMS, Cloudinary, Razorpay-test, worker, migration and end-to-end checks. KYC document workflow and payouts remain Phase 2/production dependencies, not inferred Phase 1 implementation.
