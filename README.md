# ADIVKA

ADIVKA is an India-first accommodation marketplace for guests and independent property owners. The application uses the approved top-level `frontend/` Next.js app and `backend/` NestJS API and worker. PostgreSQL with Prisma is authoritative for property, inventory, booking, payment, and audit records; Redis and BullMQ coordinate background hold expiry.

## Local setup (Windows PowerShell)

Requirements: Node.js 24.15+ on the 24.x line, pnpm 11.25.0, and Docker Desktop with Compose v2.

```powershell
corepack prepare pnpm@11.25.0 --activate
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (-not (Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
docker compose up -d
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

Keep existing local environment files. Add only missing settings by editing them locally, and never copy their values into tickets, commits, or chat. `backend/.env.example` contains development-safe defaults and commented provider settings. `frontend/.env.example` contains only the public API URL.

Start the apps in separate terminals:

```powershell
pnpm dev
pnpm worker
```

The web app is at `http://127.0.0.1:3000`, the API at `http://127.0.0.1:4000/api/v1`, Swagger at `http://127.0.0.1:4000/docs`, and liveness/readiness at `/api/v1/health/live` and `/api/v1/health/ready`.

For a deployed environment, set `STAGING_API_URL` to the API base ending in `/api/v1` and `STAGING_WEB_URL` to the web origin, then run `pnpm staging:smoke`. This read-only check exercises API liveness/readiness and the web homepage. It does not provision or deploy a staging environment.

The development seed creates clearly named local Guest, Owner, and Admin identities, one approved sample property, nightly inventory, and a zero-rate development commission rule. In local mode, select an identity in the site header. The API reads its actual role from the database. This adapter is disabled in production and is not a production sign-in system.

Email/password account registration and sign-in are also available at `/login`. Verification and password recovery messages require Resend credentials; SMS verification remains disabled until Twilio is configured. Seeded local identities remain available for exercising guest, owner, admin, and support role flows.

## Implemented application flows

- Live property search with nightly price and amenity filters, price sorting, availability checks, and property detail pages.
- Owner applications, property drafts, room types, inventory ranges, and listing submission.
- Admin owner verification and property review queues, including owner resubmission after rejection or a request for information.
- Serializable booking holds, idempotent booking creation, expiration jobs, and booking history.
- Razorpay sandbox order creation, signature verification, webhook verification/deduplication, and server-side confirmation of captured payments.
- Admin-only versioned commission rules with idempotent writes, effective dates, audit history, and immutable booking-time snapshots.
- Optional server-side Cloudinary image uploads with ownership checks, MIME and file-signature checks, and an 8 MB limit.
- Guest saved stays and threaded support conversations with owner/admin/support authorization.

Production account authentication now uses database-backed Argon2id credentials, `express-session` with Redis storage, HttpOnly cookies, CSRF protection and session-version revocation. Resend is the configured transactional-email adapter for verification and account recovery; production startup requires its credentials. SMS remains disabled until a Twilio account is configured. Administrative owner-application review is implemented; document-based KYC is Phase 2 and remains a production gate pending validated requirements. Other marketplace decisions still block safe implementation: owner-approval payment authorization/capture and expiry policy; cancellation, refund, tax and settlement terms; payouts; and production hosting. Accordingly, owner-approval checkout, paid-booking cancellation/refunds, and payouts are not exposed. Commission rates can be configured by an administrator, but final tax and settlement terms need review before production use. Razorpay code only accepts `rzp_test_` key IDs and cannot run a production payment.

Cloudinary uploads require all three backend variables (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`). Without them, the API returns an explicit unavailable response. No provider account is created by this repository setup.

## Environment variable names

Backend: `NODE_ENV`, `API_PORT`, `WEB_ORIGIN`, `DATABASE_URL`, `REDIS_URL`, `DEV_AUTH_ENABLED`, `AUTH_SESSION_SECRET`, `AUTH_SESSION_HOURS`, `AUTH_COOKIE_SAME_SITE`, `RESEND_API_KEY`, `EMAIL_FROM`, `SMS_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `INVENTORY_HOLD_MINUTES`, `RAZORPAY_CAPTURE_AUTHORIZED`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.

Frontend: `NEXT_PUBLIC_API_URL`.

Production configuration must explicitly set `DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`, `INVENTORY_HOLD_MINUTES`, `AUTH_SESSION_SECRET`, `RESEND_API_KEY`, and `EMAIL_FROM`; set `DEV_AUTH_ENABLED=false`. Configure `SMS_PROVIDER=twilio` and all three `TWILIO_*` values only after SMS credentials are provisioned. Never put authentication, payment or Cloudinary secrets in `NEXT_PUBLIC_*` variables.

## Quality checks

```powershell
pnpm db:generate
pnpm db:validate
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
```

Run `pnpm format` to format repository JavaScript, TypeScript, JSON, YAML, and CSS files.

Database migration and seed commands require PostgreSQL. The PostgreSQL concurrency test runs only in CI’s disposable `adivka_test` database; local `pnpm test` skips it by default. To run it locally, first point `DATABASE_URL` at a dedicated database whose name ends in `_test` or `-test`, migrate and seed it, then set `RUN_DB_INTEGRATION=true` for `pnpm test`. Readiness and the worker also require Redis. The repository includes a GitHub Actions workflow for dependency installation, Prisma generation and validation, migration and seed, lint, typecheck, tests, and production builds.

See [docs/13-Razorpay-Test-Mode.md](docs/13-Razorpay-Test-Mode.md) for the Test Mode webhook, checkout failure, and verification procedure. See [design/technology.md](design/technology.md), [design/architecture.md](design/architecture.md), [docs/08-Booking-Payment-Workflow.md](docs/08-Booking-Payment-Workflow.md), and [docs/09-Security-Requirements.md](docs/09-Security-Requirements.md) for the approved requirements and constraints. See [docs/implementation-progress.md](docs/implementation-progress.md) for verified results and known gaps.

See [docs/phase-1-completion-audit.md](docs/phase-1-completion-audit.md) for the implementation evidence, checks, and remaining Phase 1 gaps.
