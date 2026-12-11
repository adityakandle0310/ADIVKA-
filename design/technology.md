# ADIVKA Technology and Repository Structure

ADIVKA is a TypeScript monorepo for an accommodation marketplace. The repository is organized into a Next.js web app, a NestJS API and worker, local infrastructure, and project documentation.

## 1. Repository layout

```text
ADIVKA-/
├── backend/
│   ├── prisma/                 # Prisma schema, migrations, and seed data
│   └── src/
│       ├── auth/               # Identity and role-based access
│       ├── bookings/           # Booking API and business logic
│       ├── cloudinary/         # Image validation and Cloudinary integration
│       ├── common/             # Shared HTTP, audit, and serialization code
│       ├── config/             # Backend environment configuration
│       ├── favourites/         # Favourites API
│       ├── generated/prisma/   # Generated Prisma client
│       ├── health/             # Health endpoint
│       ├── owners/             # Owner API and business logic
│       ├── payments/           # Payment API and Razorpay integration
│       ├── prisma/             # Prisma service and module
│       ├── properties/         # Property API and business logic
│       ├── support/            # Support API
│       ├── app.module.ts       # API application module
│       ├── main.ts             # HTTP API entry point
│       └── worker.ts           # Background worker entry point
├── design/                     # Architecture, technology, and planning documents
├── docs/                       # Product, API, security, testing, and deployment docs
├── frontend/
│   └── src/
│       ├── app/                # Next.js routes and page layouts
│       ├── components/         # Shared interface components
│       └── lib/                # API client and frontend utilities
├── docker-compose.yml          # Local PostgreSQL and Redis
├── package.json               # Root scripts and Node.js requirement
├── pnpm-lock.yaml              # Locked workspace dependencies
└── pnpm-workspace.yaml         # Backend and frontend workspace definitions
```

## 2. Technology by workspace

| Area | Current technology | Repository location and responsibility |
|---|---|---|
| Workspace | pnpm workspaces | Root scripts operate on `frontend/` and `backend/` |
| Web application | Next.js, React, TypeScript, Tailwind CSS | `frontend/src/app/` contains public, account, owner, admin, and support routes |
| Web components | React, Radix UI primitives, class-variance-authority | `frontend/src/components/` contains reusable page and search components |
| Web utilities | TypeScript | `frontend/src/lib/` contains the API client, identity handling, and payment reconciliation |
| API | NestJS REST, Swagger/OpenAPI, Zod | `backend/src/` is a modular API; feature folders own their controllers and services |
| Database | PostgreSQL, Prisma, `pg` adapter | `backend/prisma/` contains the schema, migrations, and seed; `backend/src/prisma/` provides the application service |
| Authentication | Repository auth module and role guards | `backend/src/auth/` contains identity and access-control code |
| Background jobs | BullMQ and Redis | The worker starts from `backend/src/worker.ts`; Redis is provided for local development |
| Payments | Razorpay | `backend/src/payments/` contains payment handling and signature validation |
| Property images | Cloudinary | `backend/src/cloudinary/` contains image validation and provider integration |
| Shared API concerns | NestJS interceptors, filters, and validation pipe | `backend/src/common/` contains request logging, audit, error, and serialization utilities |
| Tests | Vitest; Supertest for API integration tests | Tests live beside relevant backend and frontend code |
| Local infrastructure | Docker Compose, PostgreSQL 16, Redis 7 | `docker-compose.yml` runs the local database and cache/queue service |

## 3. Runtime and dependency policy

- Use the Node.js version declared in the root `package.json` (`>=24.15.0 <25`) for local development, CI, and production.
- Use pnpm as declared by the root `packageManager` field; keep `pnpm-lock.yaml` committed and install from the lockfile.
- Keep dependency versions aligned with the workspace manifests. Upgrade related framework and adapter packages together and run the workspace checks after upgrades.
- Keep provider secrets on the server. Do not expose payment credentials or other server-only settings to the frontend.
- Add dependencies only when required by an implemented feature or an agreed operational need.

## 4. Local development and checks

The root `package.json` defines the workspace commands:

```powershell
pnpm install
docker compose up -d
pnpm db:generate
pnpm db:migrate
pnpm dev
```

Use `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` to run the project checks. The API and web app can also be started separately with `pnpm dev:api` and `pnpm dev:web`.

## 5. Deployment direction

The API and worker are separate processes from the same backend workspace; the web app is a separate frontend workspace. A managed Next.js host, container hosting for the API and worker, and managed PostgreSQL and Redis are suitable deployment options. Treat provider selection, region, data residency, uptime, and budget as decisions to confirm before production setup.

Do not introduce Kubernetes or split the API into microservices without measured scaling, ownership, or reliability needs.

## 6. Decisions to confirm

- Confirm production hosting provider, region, budget, and data-retention requirements.
- Confirm transactional email and monitoring providers before adding their integrations.
- Review payment settlement, refunds, and marketplace compliance with the payment provider and qualified advisors.
- Keep authentication changes consistent with the existing auth module unless a product decision selects a managed provider.
