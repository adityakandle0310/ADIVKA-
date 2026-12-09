# ADIVKA Implementation Progress

## Current branch

`codex/phase-1-implementation` (based on the latest inspected `main` commit at task start).

## Recorded milestones

- `cf4f6d8` — `feat: implement ADIVKA marketplace foundation`

## Implemented

- Pinned pnpm workspace with the existing `frontend/` and `backend/` folders, environment examples, local PostgreSQL 16 and Redis 7 Compose services, and GitHub Actions quality checks.
- NestJS API foundation with environment validation, API prefix, Swagger, CORS, Helmet, throttling, structured request logs, consistent exception handling, Prisma integration, and liveness/readiness endpoints.
- Provider-neutral development identity loading, database-backed roles, guest/owner/admin/support guards, ownership checks, and audit records. Production authentication remains unavailable until a provider is approved.
- Prisma domain schema and generated initial PostgreSQL migration for users/owners, properties/images, rooms, daily inventory, holds, bookings/history, payments/webhook events, refunds, commission snapshots, favourites, notifications, support, and audit records.
- Local-only seed identities, a clearly labeled sample property/room, inventory, and zero-rate demo commission rule.
- Property search/detail and owner property, room, inventory, submission, admin review, and server-side image upload APIs. Image uploads enforce property ownership, JPEG/PNG/WebP signatures, an 8 MB maximum, and a 20 image limit; Cloudinary credentials remain optional.
- Serializable, idempotent booking holds, inventory expiration worker, provider-backed Razorpay sandbox orders, checkout signature verification, raw-body webhook verification and dedupe, and server-authoritative captured-payment confirmation.
- Next.js guest discovery/detail, local identity selection, Razorpay checkout handoff, booking history/details, favourites, and support screens; owner workspace; admin property/owner review and support queue.
- Setup, environment, security boundary, and known limitation documentation.

## Verification run in this environment

- `pnpm db:generate` — passed.
- `pnpm db:validate` — passed.
- `pnpm lint` — passed with no warnings after cleanup.
- `pnpm typecheck` — passed for both workspace packages.
- `pnpm test` — passed: backend 5 tests and frontend 3 tests. The PostgreSQL concurrency test is skipped unless `RUN_DB_INTEGRATION=true` and a dedicated database name ending in `_test` or `-test` is explicitly configured.
- `pnpm build` — passed for NestJS and Next.js.
- `pnpm dev` — NestJS reported successful startup and mapped the API routes; Next.js reported ready. The follow-up HTTP probes to loopback timed out in this sandbox, so the request-level smoke check is inconclusive.
- Prisma migration application, seed against a live database, Redis readiness, worker execution, and real Razorpay sandbox interaction were not run because Docker/PostgreSQL/Redis and provider verification were unavailable here.

## Deliberately gated or incomplete

- Production authentication/session provider and registration/login.
- SMS OTP provider and delivery.
- Owner-approval booking transitions and their payment authorization/capture/release/refund policy.
- Paid booking cancellation, refund execution, owner payouts, and commission editing pending agreed marketplace terms, taxes, and payment operations.
- Cloudinary upload execution until credentials are configured.
- Full user management, financial/admin reporting, audit viewer, notifications delivery, and support automation.
- Production hosting/deployment and operational monitoring integration.

## Next milestone

Run CI against its disposable PostgreSQL service, exercise migration+seed and the concurrent inventory test, then review the workflow results and close outstanding booking, auth, tax, commission, KYC, and payout decisions before expanding the gated marketplace flows.
