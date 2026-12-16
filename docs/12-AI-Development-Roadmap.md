# ADIVKA — AI Coding-Agent Instructions and Development Roadmap

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)  
**Audience:** Developers, technical contributors, and AI coding assistants working in this repository.

## Confirmed Business Decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. The applicable property or booking policy determines the mode, and the backend enforces it.
- **Revenue model:** Commission on bookings. Authorized admins can configure commission rates and calculation bases. The applicable commission terms are snapshotted on each booking. Owner subscription revenue is excluded from the initial model.
- **Brand:** ADIVKA.

## 1. Product Context

Build ADIVKA as an original, India-first, multi-owner accommodation marketplace with Guest, Owner, and Admin experiences.

All implementation must follow the approved requirements and architecture in `docs/` and `design/`.

Do not copy another company's branding, source code, proprietary text, or exact interface.

The backend is authoritative for:
- User permissions and resource ownership.
- Property verification and publication.
- Pricing, discounts, and inventory.
- Booking creation and confirmation.
- Payment verification and refund processing.
- Commission calculation and financial records.

## 2. Mandatory Technology Stack

Follow `design/technology.md` as the authoritative technology reference. Do not independently replace approved technologies.

| Area | Approved technology |
|---|---|
| Language | TypeScript |
| Frontend | Next.js + React |
| UI | Tailwind CSS + shadcn/ui |
| Backend | NestJS REST API |
| API documentation | OpenAPI/Swagger |
| Validation | Zod shared schemas and NestJS validation pipes |
| Database | PostgreSQL + Prisma |
| Cache and background jobs | Redis + BullMQ |
| Authentication | Managed authentication/session library |
| Payments | Razorpay |
| Media storage | Cloudinary |
| Transactional email | Provider such as Resend |
| Edge and DNS protection | Cloudflare |
| Monitoring | Sentry and structured logs |
| Testing | Jest or Vitest, Supertest, Playwright |
| CI/CD | GitHub Actions |
| Local infrastructure | Docker Compose |
| Package manager | pnpm |

### Architecture principles

- Use a modular monolith for the initial product.
- Keep frontend, API, and background-worker responsibilities separate.
- Use managed PostgreSQL and Redis services for production.
- Deploy Next.js to Vercel or another suitable managed Next.js host.
- Deploy the NestJS API and background workers as managed containers.
- Do not introduce Kubernetes or microservices into the initial launch without an approved architectural decision.
- Keep dependencies and scripts organized and documented.

## 3. Mandatory Engineering Rules

1. Read the relevant requirements, architecture, database, security, and workflow documentation before implementing a feature.
2. Do not invent business rules where documentation identifies a pending decision. Request clarification or use an explicitly approved configuration.
3. Follow the approved technology stack and existing repository conventions.
4. Keep frontend and backend responsibilities separate.
5. Enforce authentication, authorization, resource ownership, pricing, inventory, booking, payment, refund, and commission rules on the backend.
6. Never trust user IDs, roles, totals, discounts, inventory, or payment status supplied by the browser.
7. Never commit actual environment secrets, private keys, provider credentials, or production data.
8. Validate every API input using the approved validation approach.
9. Add tests for success, failure, authorization, boundary conditions, and relevant concurrency scenarios.
10. Do not silently change API contracts, database models, business rules, or state transitions. Update documentation and tests when an approved change is made.
11. Prefer small, reviewable changes over generating the entire system in one step.
12. Use database transactions and appropriate concurrency controls for inventory and booking operations.
13. Make payment and webhook processing idempotent.
14. Maintain audit records for important booking, payment, refund, owner-verification, and administrative actions.
15. Keep financial history consistent. Do not recalculate historical booking commissions using newly configured commission rules.

## 4. Development Roadmap

### Phase 0 — Requirements and Repository Foundation

- Review all approved business decisions and requirements.
- Verify the existing repository structure and Git status.
- Preserve the existing ADIVKA repository, folder names, and Git history.
- Confirm the implementation plan against `design/technology.md`.
- Establish TypeScript, pnpm, formatting, linting, and coding conventions.
- Configure `.gitignore`, `.env.example`, and repository documentation.
- Establish pull-request, branch, and code-review workflows.

### Phase 1 — Technical Foundation

- Initialize the Next.js frontend and NestJS backend.
- Establish the modular monolith structure.
- Configure PostgreSQL, Prisma, Redis, and BullMQ.
- Add environment validation and configuration management.
- Add API versioning and OpenAPI/Swagger documentation.
- Implement health and readiness endpoints.
- Configure centralized exception handling and structured request logging.
- Add CORS, security headers, and request validation.
- Establish GitHub Actions CI and the initial automated test setup.
- Configure Docker Compose for local development.

### Phase 2 — Identity, Roles, and Owner Verification

- Integrate the approved managed authentication/session library.
- Implement Guest, Owner, and Admin authorization.
- Enforce role-based and resource-level access control.
- Provide a secure admin bootstrap process without public admin registration.
- Implement owner onboarding and profile management.
- Implement owner KYC/document submission and verification workflows.
- Prevent unverified or unapproved owners from publishing properties.
- Record verification decisions and administrative actions.

### Phase 3 — Property and Inventory Management

- Implement property creation, editing, moderation, and publication.
- Implement room types, amenities, media, policies, and property details.
- Implement rate plans and date-based pricing.
- Implement inventory calendars and availability management.
- Support appropriate inventory constraints and concurrent updates.
- Implement property-specific booking confirmation configuration.
- Add owner dashboards for property and inventory management.

### Phase 4 — Guest Discovery and Search

- Implement property search, filters, sorting, and pagination.
- Implement property detail pages.
- Integrate the approved maps provider when selected.
- Implement availability queries.
- Implement server-side pricing and quote calculations.
- Build responsive and accessible guest experiences.
- Add automated search and pricing tests.

### Phase 5 — Booking and Payments

- Implement booking creation with idempotency.
- Implement inventory holds and their expiry through BullMQ workers.
- Support both instant confirmation and owner approval.
- Implement server-side Razorpay order creation and payment verification.
- Implement verified webhook processing and reconciliation.
- Separate booking, payment, and refund state management.
- Implement cancellation and refund workflows after product decisions are approved.
- Implement commission calculation and booking-time commission snapshots.
- Test concurrent booking attempts, inventory conflicts, duplicate events, and payment failures.
- Do not enable real payments until provider, legal, security, and operational readiness checks pass.

**Mandatory booking rules:**

- A browser redirect or frontend callback must never independently confirm a booking.
- Instant confirmation requires server-side payment verification and successful inventory validation.
- Owner-approval bookings remain `PENDING_OWNER_APPROVAL` without payment until an authorized owner approves; approval revalidates inventory before payment order creation.
- Rejection or timeout before payment produces an audited outcome and releases any active hold under the approved inventory policy; no refund is due.
- Payment and webhook operations must be idempotent.
- Commission rate, calculation basis, and calculated amount must be snapshotted for each booking.

### Phase 6 — Operations and Engagement

- Implement guest booking history and account features.
- Implement wishlists and reviews according to approved scope.
- Implement guest and owner notifications.
- Implement owner booking dashboards and operational analytics.
- Implement support and dispute workflows.
- Implement admin moderation, reports, and commission management.
- Finalize payout lifecycle states, settlement eligibility, calculation rules, approval thresholds, partial-settlement policy, and provider integration after financial and compliance decisions are approved.
- Implement payout database models, including payouts, payout items, and payout adjustments.
- Implement transaction-safe payout creation and booking-level financial allocation.
- Implement administrative payout listing, detail, creation, approval, execution, and adjustment APIs with role-based authorization.
- Implement owner-facing payout and settlement history APIs with strict owner-level access controls.
- Implement BullMQ payout execution and provider reconciliation workers with idempotency, controlled retries, and failure recovery.
- Implement payout audit history and financial reporting.
- Test payout calculations, authorization, concurrent allocation, duplicate prevention, provider reconciliation, and failure recovery.
### Phase 7 — Hardening and Launch

- Conduct security and access-control reviews.
- Conduct booking and payment concurrency testing.
- Perform load and performance testing.
- Verify accessibility and responsive behavior.
- Complete staging acceptance tests.
- Test backup restoration and disaster recovery procedures.
- Verify production payment-provider configuration and webhook processing.
- Complete privacy, terms, cancellation, and refund policy reviews.
- Confirm support and operational staffing.
- Configure monitoring, alerting, and incident response.
- Complete deployment and rollback rehearsals.
- Launch through a controlled production rollout.

## 5. Suggested Repository and Module Structure

Follow the actual repository structure and approved architecture. The following is a logical module guide, not a requirement to create every directory immediately.

```text
ADIVKA/
├── design/
├── docs/
├── assets/
├── apps/
│   ├── web/
│   │   └── src/
│   │       ├── app/
│   │       ├── components/
│   │       ├── features/
│   │       ├── hooks/
│   │       └── services/
│   └── api/
│       └── src/
│           ├── modules/
│           │   ├── auth/
│           │   ├── users/
│           │   ├── owners/
│           │   ├── properties/
│           │   ├── rooms/
│           │   ├── inventory/
│           │   ├── search/
│           │   ├── bookings/
│           │   ├── payments/
│           │   ├── commissions/
│           │   ├── reviews/
│           │   ├── support/
│           │   └── admin/
│           ├── common/
│           └── config/
├── packages/
│   └── shared/
├── prisma/
├── tests/
├── .env.example
├── .gitignore
├── package.json
└── pnpm-workspace.yaml
```

The final workspace layout must be consistent with the existing repository and approved architecture. Do not restructure the repository merely to match this example.

## 6. AI Coding-Agent Task Prompt Template

Use the following prompt when assigning implementation work to an AI coding assistant:

> Read `README.md`, `design/technology.md`, the relevant architecture documents, and the applicable files in `docs/` before making changes.
>
> Implement only the requested feature. First summarize the requirements, relevant business rules, and files you intend to change.
>
> Follow the approved ADIVKA technology stack and existing repository conventions. Use TypeScript, Next.js, NestJS, PostgreSQL, Prisma, Redis, and BullMQ where applicable.
>
> Enforce validation, authentication, authorization, and resource ownership on the backend. Never trust client-supplied pricing, roles, inventory, booking status, or payment status.
>
> Preserve both booking confirmation modes and all applicable booking, inventory, payment, refund, and commission rules.
>
> Add appropriate unit, integration, API, and end-to-end tests for success, failure, unauthorized access, edge cases, and concurrency where relevant.
>
> Update API, database, architecture, and requirements documentation when an approved contract or design changes.
>
> Do not introduce unapproved technologies, unnecessary dependencies, secrets, unrelated refactoring, or undocumented business rules.
>
> Make small, reviewable changes. Do not stage, commit, push, or force-push changes unless explicitly authorized.
>
> At completion, report:
> - Files created or modified.
> - Implementation details.
> - Commands and tests executed.
> - Test results.
> - Security and authorization considerations.
> - Unresolved business or technical decisions.

## 7. Definition of Done

A development task is complete only when:

- The requested functionality is implemented.
- Approved requirements and business rules are followed.
- Input validation and backend authorization are enforced.
- Relevant success, failure, and edge cases are handled.
- Appropriate automated tests pass.
- API and database contracts are documented.
- Security and error handling are reviewed.
- No secrets or unrelated changes are introduced.
- The changes are reviewable and their limitations are documented.

Payment, inventory, refund, commission, payout, and administrative features require additional security, financial-integrity, and concurrency review.

## 8. Decisions and Dependencies Requiring Product Approval

The following items require confirmation before the relevant production functionality is finalized:

- Cancellation and refund policies.
- Owner approval response deadline and inventory-retention policy.
- Commission percentage, calculation basis, tax treatment, and settlement.
- GST, invoicing, owner KYC, and applicable marketplace obligations.
- Razorpay production approval, webhook configuration, and payment capabilities.
- Maps provider.
- Transactional email, SMS, and WhatsApp providers.
- Hosting and production infrastructure.
- Support operations and escalation process.
- Backup retention, RPO, and RTO targets.

Do not invent legal, tax, financial, or provider-specific rules. Validate them with qualified advisors and relevant providers.

## 9. Next Development Step — Technical Foundation

Before implementing customer-facing features:

1. Inspect the existing `frontend/`, `backend/`, `assets/`, `design/`, and `docs/` directories and current Git status. Preserve existing files and repository history.
2. Verify that the implementation follows `design/technology.md`. Do not introduce Express, MongoDB, Mongoose, or an alternative frontend stack in place of the approved technologies.
3. Confirm the existing repository layout and decide whether a workspace adjustment is genuinely necessary. Obtain approval before major restructuring.
4. Establish the Next.js frontend and NestJS API foundation using TypeScript.
5. Configure PostgreSQL, Prisma, Redis, BullMQ, environment validation, health endpoints, and automated tests.
6. Configure shared validation contracts, API documentation, logging, security middleware, and CI.
7. Establish managed authentication and implement role/resource authorization.
8. Implement owner onboarding and verification before allowing property publication.
9. Implement property, room, rate-plan, and inventory management before guest booking.
10. Implement booking holds, both confirmation modes, payment verification, webhooks, commissions, refunds, and settlement with appropriate integration and concurrency tests.

**India launch note:** INR is the initial currency assumption. Confirm GST and tax presentation, invoicing, owner KYC, payout processes, cancellation/refund rules, and payment-provider requirements before production. Do not hard-code unverified tax rates or legal interpretations into application code.
