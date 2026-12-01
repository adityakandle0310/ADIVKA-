# ADIVKA Technology

## 1. Recommended stack

ADIVKA is an India-first accommodation marketplace connecting guests with independent property owners. The first release targets a small pilot (approximately 500 registered users as an initial planning target), with a production-minded foundation and managed infrastructure.

| Layer | Choice | Rationale | Alternatives considered |
|---|---|---|---|
| Language | TypeScript | Shared language across web, API and worker; strong typing reduces integration errors | JavaScript (less type safety), Python (separate ecosystem) |
| Web | Next.js + React | Server-rendered/public property pages, SEO, owner and guest dashboards | Vite + React (good SPA, less built-in SEO/SSR) |
| UI | Tailwind CSS + shadcn/ui | Fast consistent UI with components the team can own | CSS modules, other component libraries |
| API | NestJS REST API | Modular structure, dependency injection, guards and validation conventions | Express (lighter, less structure), Fastify directly |
| API contract | OpenAPI/Swagger | Generated, inspectable API documentation and client integration | GraphQL (not needed for MVP) |
| Validation | Zod for shared schemas; NestJS validation pipes at API boundary | Explicit request contracts and useful validation errors | class-validator alone |
| Database | PostgreSQL | Relational booking/payment domain, transactions, constraints and date-range operations | MongoDB (possible, but relational consistency is central here) |
| ORM / migrations | Prisma | Typed database access and repeatable migrations | Drizzle, SQL-first migrations |
| Cache / coordination | Redis | Shared rate-limit counters, short-lived cache and queue coordination | In-memory cache (not shared across replicas) |
| Jobs | BullMQ + Redis | Retryable email, reminders, expiry and reconciliation jobs | Cron-only jobs (less resilient), managed queue service |
| Images | Cloudinary | Upload transformation, resizing and CDN delivery | S3 + CloudFront (more control, more setup) |
| Payments | Razorpay (India) | Supports payment order and webhook integration for Indian launch | Other RBI-authorized payment providers; select after commercial review |
| Authentication | Managed auth or a well-maintained session library | Avoid implementing password/session primitives from scratch | Custom auth (not recommended for MVP) |
| Email | Transactional email provider (e.g. Resend) | Booking and account emails with delivery tracking | SMTP (more operational burden) |
| Edge / DNS | Cloudflare | DNS, TLS support and basic edge protection | Provider DNS / managed CDN |
| Monitoring | Sentry + structured application logs | Error visibility and release debugging | Provider-only logs (less cross-service context) |
| Testing | Jest or Vitest; Supertest; Playwright | Unit, API integration and browser end-to-end tests | Cypress for browser tests |
| CI/CD | GitHub Actions | Automated checks and deployment workflow | Provider-specific build pipelines |
| Local environment | Docker Compose | Reproducible local PostgreSQL and Redis | Native local installs |

## 2. Version and dependency policy

Use currently supported stable releases at project bootstrap; pin exact versions in package manifests and commit the lockfile. Do not use floating `latest` dependencies in production.

| Runtime / tool | Requirement |
|---|---|
| Node.js | Node 22 LTS or newer supported LTS; use the same major in local, CI and production |
| TypeScript | Supported stable 5.x+ release compatible with selected framework versions; pin exact version |
| Next.js / React | Current supported stable releases compatible with Node runtime; pin exact versions |
| NestJS | Current supported stable release; pin exact version |
| PostgreSQL | PostgreSQL 16+ managed service (use a supported provider version) |
| Redis | Redis 7+ compatible managed service |
| Prisma | Current stable release compatible with PostgreSQL and Node; pin CLI and client together |
| Package manager | pnpm; pin version through `packageManager` in root `package.json` |
| Containers | Docker Compose v2 for local development; production images built from locked dependencies |

The exact framework patch versions must be verified during repository setup and recorded in the lockfile. Framework compatibility is more important than independently selecting the newest version of each package.

## 3. Important dependency groups

- Web: `next`, `react`, `react-dom`, `tailwindcss`, `zod`, form library (e.g. React Hook Form), OpenAPI-generated or typed API client.
- API: `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-*`, `@nestjs/config`, `@nestjs/swagger`, `prisma`, `@prisma/client`, PostgreSQL driver, `zod` or compatible validation adapter.
- Jobs: `bullmq`, `ioredis` (or the Redis client supported by the selected BullMQ version).
- Security / operations: secure session/auth library, `helmet` or equivalent security headers, request ID and structured logger, Sentry SDK, rate-limit integration backed by Redis.
- Tests: test runner, API test client, Playwright, test database utilities.

Keep dependencies minimal. Add a package only when a feature or operational requirement needs it. Check maintenance status, license, security advisories and compatibility before adopting a new dependency.

## 4. Hosting for the first release

- Web: Vercel or another managed Next.js host.
- API and worker: managed container/application hosting (e.g. Render or Railway), deployed as separate processes from the same codebase.
- PostgreSQL and Redis: managed services with backups and access controls.
- Images: Cloudinary.
- DNS and edge: Cloudflare.

Use separate staging and production environments. Provider selection and pricing are open until expected region, data residency, uptime and budget are confirmed. Choose India-region resources where available and appropriate for latency and compliance.

## 5. Upgrade path

Do not start with Kubernetes or microservices. When measured requirements justify it, containerize API/worker and consider AWS ECS/Fargate, RDS PostgreSQL, ElastiCache, S3/CloudFront, Secrets Manager and CloudWatch. Extract a service only when a clear ownership, scaling or reliability boundary exists.

## 6. Assumptions and open questions

- [ ] Confirm the repository is the ADIVKA marketplace and align this document with existing code before implementation.
- [ ] Confirm whether the team prefers a managed authentication provider or library-based sessions.
- [ ] Confirm payment provider, settlement/payout requirements, refund policy and marketplace compliance with a qualified advisor/provider.
- [ ] Confirm hosting budget, preferred region and data retention requirements.
- [ ] Confirm final package versions at scaffold time and commit the lockfile.

## 7. Requirements from the system architecture brief

Use a TypeScript-first modular monolith: Next.js + React + TypeScript for the guest/owner website; NestJS REST API with OpenAPI; PostgreSQL + Prisma for transactional records; Redis + BullMQ for shared rate limits and background jobs. Keep the API as one application and deploy the worker separately.

Use Cloudinary for property images, Razorpay for India-focused payments, a transactional email provider such as Resend, and Sentry plus structured logs for monitoring. Keep payment secrets server-side; never store card numbers or CVV.

Initial managed deployment may use Vercel (web), Render or Railway (API/worker), managed PostgreSQL and Redis, Cloudinary, Cloudflare and GitHub Actions. Verify current pricing, quotas, region and provider support before choosing. Consider AWS (Route 53, CloudFront, WAF, ECS/Fargate, ALB, RDS PostgreSQL, ElastiCache, S3, Secrets Manager, CloudWatch and ECR) only when measured needs justify it.

Suggested dependency groups: Next.js/React/TypeScript/Tailwind/shadcn-ui; NestJS/REST/OpenAPI; Prisma/PostgreSQL; Redis/BullMQ; Razorpay and Cloudinary SDKs; Vitest or Jest, Supertest and Playwright; Docker Compose and GitHub Actions.

**Version policy:** choose current stable compatible releases at project initialization, pin the lockfile and Node.js LTS version (`.nvmrc`/`engines`), and verify official support rather than hardcoding stale versions in this design document.
