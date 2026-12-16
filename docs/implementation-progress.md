# ADIVKA Implementation Progress

## Current branch

`codex/phase-1-completion` (current HEAD `e536365`; based on the inspected `main` commit `c67a487`).

**Current status (2026-12-16):** the two-hour owner-approval/15-minute payment workflow and the seven approved property categories are implemented and locally verified. This supersedes the earlier dated entries below that describe those decisions as unresolved. Overall Phase 1 remains partial; see the current [completion report](phase-1-completion-report.md).

## Recorded milestones

- `cf4f6d8` — `feat: implement ADIVKA marketplace foundation`
- `ec3871c` — `ci: run quality checks on all branches`

## Implemented

- Pinned pnpm workspace with the existing `frontend/` and `backend/` folders, environment examples, local PostgreSQL 16 and Redis 7 Compose services, and GitHub Actions quality checks.
- NestJS API foundation with environment validation, API prefix, Swagger, CORS, Helmet, throttling, structured request logs, consistent exception handling, Prisma integration, and liveness/readiness endpoints.
- Provider-neutral development identity loading, database-backed roles, guest/owner/admin/support guards, ownership checks, and audit records. Email/password auth uses `express-session` with Redis-backed sessions, CSRF protection and revocation; live provider delivery and deployed session verification remain outstanding.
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
- Owner-approval listings remain unpublished pending an approved response deadline and inventory-retention policy. The selected sequence is payment only after owner approval. Tax and fee calculations remain blocked pending explicit approved rates and treatment.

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

Keep owner-approval bookings disabled until the owner response deadline and inventory-retention policy are approved. Paid cancellation/refunds remain gated on policy and provider behavior. Resolve the property-type vocabulary. Provision staging and complete external provider and authenticated end-to-end checks. KYC document workflow and payouts remain Phase 2/production dependencies, not inferred Phase 1 implementation.

## 2026-12-16 continuation

- Continued on the existing `codex/phase-1-completion` branch; did not regenerate the project, commit, or push. Preserved the existing unrelated untracked `.agents/`, `.claude/`, `.windsurf/`, `backend/skills-lock.json`, and root `pnpm` items.
- Started the existing PostgreSQL 16 and Redis 7 Compose services; both report healthy. PostgreSQL is accepting connections and Redis responds to `PING`.
- Verified the existing `adivka_test` database was isolated, already had six migrations and a labeled seed, then ran both PostgreSQL inventory concurrency tests. Post-test checks found zero leftover test bookings and active holds. No migration/seed/reset was run and no write was made to `adivka`.
- API liveness and readiness returned HTTP 200 with the API connected only to `adivka_test`; readiness confirmed database and Redis health. Read-only dev-database lookup verified the supplied booking reference and its payment/booking state.
- Added notification dispatcher/delivery tests and retry recovery for pending notifications, safer worker failure logging, idempotent guest notification for provider-verified payment failure, and explicit frontend text for that notification. Added tests for these paths.
- Latest automated verification: backend **182 passed, 0 skipped** across 23 files, including both PostgreSQL integration tests; frontend **8 passed** across 3 files. Backend/frontend lint, typecheck and production builds, Prisma validation, configured Prettier check, `git diff --check`, and Docker Compose configuration pass. API local health probes pass.
- Razorpay test-mode credentials are present in `backend/.env`; their values were not displayed and no provider API call was made. Resend/email sender, Cloudinary and Maps configuration are absent. No real provider delivery/upload, staging deployment, or browser E2E journey was exercised.
- Recorded the user's payment sequence decision across the business/workflow documentation: owner approval, inventory revalidation, then order creation and payment. The owner response deadline and whether inventory stays reserved during owner review remain unresolved, so the owner-approval implementation is still blocked. The supported property-type vocabulary is also unresolved.
- A PostgreSQL adapter deprecation warning appeared during integration tests (`pg` reports a query while the client is already executing one); the tests passed. This warning remains to be traced to the adapter/runtime call path.
- Current work remains uncommitted per the latest execution instruction. The branch has pre-existing commits ahead of origin; no push was made.

## Owner-approval and category implementation — 2026-12-16

- Implemented owner-approval booking with an exact two-hour response period and active inventory reservation. Approval creates the payment record and a 15-minute guest payment window; reject/timeout releases inventory. Payment expiry releases the hold and expires booking/payment. Verified capture is required to confirm; late authorizations/captures route to review.
- Added owner/admin approve and reject endpoints, owner dashboard actions, guest countdown/status/payment UI, idempotent lifecycle notifications, and worker-side deadline processing using PostgreSQL state as authority.
- Added the approved category enum and nullable legacy-safe migration, owner category forms, search category filter, and guest-facing category display for Hotel, Resort, Homestay, Guest House, Hostel, Apartment, and Villa.
- Added exact-deadline, retry, duplicate decision/webhook, authorization, category validation, payment expiry, and PostgreSQL inventory concurrency tests.
- Migration `20261216120000_owner_approval_and_property_categories` was applied only to `adivka_test`; the five PostgreSQL integration cases passed there. The existing PostgreSQL/Redis named volumes remain in place, and no migration/seed/reset/write was performed against `adivka`.
- Final local verification: backend 199 passed / 5 DB cases skipped in the ordinary run, plus 5/5 DB integration cases passed separately; frontend 9 passed; both typechecks, both linters, both production builds, Prisma generation/validation, Prettier, and diff whitespace checks passed.
- No live Razorpay operation, external email delivery, staging deployment, or authenticated browser E2E was performed. Work remains uncommitted; no push was made.

## Admin payment review and refund management — 2026-12-17

- Added admin-only payment-review pagination/search, provider/payment/booking/hold/audit detail inspection, and a reasoned provider reconciliation action. The action uses the existing payment confirmation transaction; it confirms only if the verified capture, original active inventory hold, all inventory counters, and payment deadline pass. Expired holds stay in review.
- Added Razorpay full/partial refund initiation, stable local idempotency metadata/provider receipt, `X-Refund-Idempotency`, Payment-row locking plus serializable balance reservation, provider refund ID storage, explicit pending/error handling, manual provider reconciliation, and signed/idempotent `refund.created`, `refund.processed`, and `refund.failed` handling.
- Added audited admin actions, final refund/payment state synchronization, guest in-app/email refund status notifications, admin refund queue/detail/history/forms, and API/security/payment QA documentation.
- Added bounded retries for PostgreSQL serializable conflicts before returning a retryable refund reservation error. The payment row lock and captured-balance invariant remain authoritative; no provider call occurs until the reservation commits.
- Applied the additive migration `20261217120000_payment_review_refunds` only to local `adivka_test`. Prisma reports all eight migrations applied and the schema up to date. The `adivka` development database was not modified.
- Final local checks: backend **220 passed, 6 integration cases skipped by default**; frontend **10 passed**. The five booking/inventory PostgreSQL integration cases and the refund-balance concurrency case each passed against `adivka_test` when run sequentially. Backend/frontend typechecks and linters, both production builds, Prisma validation, Prettier check, and `git diff --check` passed.
- Razorpay requests remain mocked; no Test Mode or live payment/refund call was sent. The integration suites emit the existing `pg` concurrent-query deprecation warning. Staging, real provider delivery, and authenticated browser E2E remain unverified.
- This continuation remains uncommitted and on `codex/phase-1-completion`; no push was made.

## Notification delivery reliability — 2026-12-17

- Audited notification state/migration history, BullMQ dispatch IDs and retry behavior, Resend SDK idempotency forwarding, and worker shutdown. BullMQ deduplicates a repeated job ID only while that queue job remains retained; the notification row claim remains the final duplicate-send guard.
- Added atomic notification claim tokens and recovery generations so an old worker cannot overwrite a newer claim. Stale recovery keeps the existing 15-minute threshold, records its count/time, permits at most three recovery generations, and uses a 60-second Resend request timeout to keep normal work well inside that lease.
- Made queue IDs stable within a recovery generation and set queue attempts from the remaining persisted claim budget. The database caps actual delivery claims at five. Failed BullMQ job records are retained for a bounded period so pending work can be dispatched again after a transient database outage.
- Added a durable first possible Resend attempt timestamp and a conservative migration backfill for pre-existing pending/processing rows that had already consumed attempts. The dispatcher stops automatic retries one hour before Resend's documented 24-hour idempotency retention expires; old ambiguous outcomes are retained locally and marked `FAILED` with an explicit unknown-outcome code rather than risking a duplicate send.
- The Resend adapter forwards the stable key and abort signal, requires a provider email ID before reporting acceptance, and exposes only a generic delivery error. Worker logs contain job metadata/error names, not email addresses, credentials, or message content. Shutdown waits for active jobs and pending terminal-state writes and records cleanup failures with a nonzero exit status.
- Added mocked tests for concurrent dispatch/claims, stale versus active processing, recovery limits, retry/key reuse, provider acceptance followed by a failed local state write, provider-window expiry, exhausted retries, stale-generation fencing, skipped email, and sanitized Resend adapter behavior.
- Verification: focused notification/adapter tests **18 passed**; full backend **228 passed, 6 guarded database cases skipped by default**; backend typecheck, lint, Prisma validation/generation, repository formatting, and `git diff --check` passed. No database integration suite was run, no real email was sent, and no payment/provider call was made.
- Email delivery remains bounded retry-based rather than exactly once. Staging, authenticated browser E2E, and real Resend delivery remain separate verification gates; Phase 1 is not declared complete.
- Work remains on `codex/phase-1-completion` and uncommitted; no push was made.
