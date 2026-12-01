# ADIVKA Implementation Plan

## Delivery approach

ADIVKA is delivered as a modular monolith with a Next.js web app, NestJS REST API, PostgreSQL, Redis/BullMQ worker and managed integrations. Each phase ends with a deployable, usable increment. Keep `main` in a working state; use feature branches, code review and automated checks.

A phase is complete only when its exit criteria are met and its deliverables are deployed to the appropriate environment.

## Phase 1 - Foundation and Core

### Objectives

Create the development foundation and deliver the minimum end-to-end marketplace: owner listing → guest discovery → booking/inventory hold → payment confirmation → booking visibility and notification.

### Task checklist

- [ ] Confirm existing repository structure, stack and current implementation before changing files.
- [ ] Establish monorepo/project structure for `web`, `api` and `worker` (or document justified alternative).
- [ ] Add TypeScript configuration, lint/format rules, environment validation and secret-safe `.env.example` files.
- [ ] Set up Docker Compose for local PostgreSQL and Redis.
- [ ] Create PostgreSQL schema and migrations for users, owner profiles, properties, room types/inventory, bookings and payments.
- [ ] Implement authentication, verified contact and `GUEST` / `OWNER` / `ADMIN` roles.
- [ ] Implement object-level authorization and owner ownership checks.
- [ ] Implement owner property creation/editing, image upload and admin publish/verification flow.
- [ ] Implement public property listing/detail and basic date/guest search with pagination.
- [ ] Implement availability check and transaction-safe inventory hold/expiry.
- [ ] Implement booking state transitions and owner approval/instant-confirmation policy.
- [ ] Integrate payment gateway sandbox: server-side order creation, webhook signature verification and idempotent processing.
- [ ] Implement booking history/status and confirmation notification.
- [ ] Add basic structured logs, health endpoint and error response format.
- [ ] Deploy a staging MVP with test credentials and payment sandbox.

### Deliverables

- Working local development environment.
- Database schema and repeatable migrations.
- Guest, owner and admin core flows.
- End-to-end sandbox booking and payment flow.
- API documentation for implemented endpoints.
- Staging deployment and initial README setup instructions.

### Exit criteria (definition of done)

- [ ] A guest can discover a published property, select dates, create a booking, complete sandbox payment and see the correct booking status.
- [ ] An owner can create a property and manage inventory/booking requests.
- [ ] Admin can publish a property and inspect booking/payment records.
- [ ] Concurrent booking tests demonstrate no overselling for the supported inventory model.
- [ ] Repeated payment webhook events do not duplicate state changes.
- [ ] Authorization tests prove users cannot access or modify another user's private resources.
- [ ] Staging build is reproducible from documented setup.

## Phase 2 - Feature Expansion and Hardening

### Objectives

Add agreed extra features and strengthen security, reliability, API behavior and performance without breaking Phase 1 flows.

### Task checklist

- [ ] Add Redis-backed rate limiting with endpoint-specific policies for auth, search, booking, payment, reviews and admin.
- [ ] Add request body limits, pagination maximums, timeouts and database query safeguards.
- [ ] Standardize input validation and centralized exception/error handling.
- [ ] Add structured logs, request IDs, Sentry/error monitoring and operational alerts.
- [ ] Implement background jobs for hold expiry, notification retries and payment reconciliation.
- [ ] Add refund/cancellation workflow according to approved business policy.
- [ ] Add reviews for eligible completed bookings and moderation controls.
- [ ] Improve search filters, sorting, indexes and query performance.
- [ ] Add verification evidence access control, timestamp and recheck workflow.
- [ ] Add admin support/dispute actions and audit logging for sensitive changes.
- [ ] Review CORS, CSRF where applicable, security headers, cookie/session settings and secret handling.
- [ ] Run dependency/security scans and resolve critical/high findings.
- [ ] Measure and tune slow endpoints using realistic data.

### Deliverables

- Hardened API and web flows.
- Rate-limit and security configuration documented.
- Background worker and retry policies.
- Refund/reconciliation and selected Phase 2 features.
- Monitoring dashboard/alerts and performance findings.

### Exit criteria (definition of done)

- [ ] Limits return `429` consistently and do not depend solely on in-memory counters.
- [ ] Invalid input, unauthorized access and external-provider failures return safe, predictable responses.
- [ ] Background jobs retry safely and are idempotent where needed.
- [ ] No critical/high security findings remain unresolved without documented risk acceptance.
- [ ] Core booking/payment flow remains functional in staging after hardening.
- [ ] Performance baseline and identified bottlenecks are documented.

## Phase 3 - Testing and Quality

### Objectives

Establish automated confidence in business logic, integrations and user journeys; prepare controlled production release.

### Task checklist

- [ ] Write unit tests for pricing, availability, booking state transitions, permissions and payment state handling.
- [ ] Write integration tests against a test PostgreSQL database for transactions, constraints and inventory concurrency.
- [ ] Test Redis rate limiting and background job retries.
- [ ] Test payment webhook signature failures, duplicate events, out-of-order events and reconciliation cases.
- [ ] Write Playwright end-to-end tests for guest, owner and admin critical flows.
- [ ] Add test fixtures and deterministic test data; never use real production payment credentials in CI.
- [ ] Set up GitHub Actions for lint, type-check, unit/integration tests, build and dependency/security checks.
- [ ] Set a coverage target of at least 80% for critical backend business logic; prioritize meaningful branch/behavior coverage over a global vanity percentage.
- [ ] Add load tests for search and booking endpoints using realistic concurrency and inventory.
- [ ] Fix bugs, remove duplication and profile slow queries/API paths.
- [ ] Test backup restore and document recovery steps.
- [ ] Perform a release checklist and security review.

### Deliverables

- Automated unit, integration and end-to-end test suites.
- CI pipeline required for pull requests.
- Coverage report for critical modules.
- Load-test and performance report.
- Release candidate with known issues documented.

### Exit criteria (definition of done)

- [ ] CI passes on the release candidate.
- [ ] Critical backend business logic meets the 80% coverage target; exceptions are documented with rationale.
- [ ] Critical user journeys pass end-to-end tests.
- [ ] Load test meets the agreed latency/error-rate target for the initial launch workload.
- [ ] No open release-blocking defects or critical/high security findings.
- [ ] Backup restoration has been successfully demonstrated.

## Phase 4 - Iteration and Release

### Objectives

Release a controlled pilot, learn from actual guest/owner behavior and continuously refine the product until the project goals in `project.md` are met.

### Task checklist

- [ ] Complete README, local setup guide, user/owner usage guide and API documentation.
- [ ] Complete privacy, terms, cancellation/refund and owner policy content with appropriate professional review.
- [ ] Configure production domain, TLS, secrets, backups, monitoring, alerts and access controls.
- [ ] Verify production payment settings and webhook URLs with the payment provider.
- [ ] Run smoke tests and a small internal booking before public pilot.
- [ ] Launch to a limited inventory/region and defined cohort.
- [ ] Collect guest and owner feedback and track metrics defined in `project.md`.
- [ ] Review booking failures, listing mismatch, check-in denial, support costs and owner response times weekly during pilot.
- [ ] Prioritize improvements by user impact, reliability, cost and evidence—not feature volume.
- [ ] Repeat: feedback → issue/metric → change → tests → staged deploy → review.
- [ ] Expand region/inventory only when operational capacity and unit economics support it.

### Deliverables

- Production pilot release.
- Complete user, owner, setup and API documentation.
- Operational runbook, rollback and incident response notes.
- Pilot metrics report and prioritized iteration backlog.
- Release notes for each improvement cycle.

### Exit criteria (definition of done)

- [ ] Production smoke tests pass and the team can deploy/rollback safely.
- [ ] Support and incident escalation responsibilities are assigned.
- [ ] Pilot metrics are collected with a defined baseline and review cadence.
- [ ] Product goals in `project.md` are either met or explicitly revised based on evidence.
- [ ] Known limitations, open risks and next iteration are documented.

## Assumptions and open questions

- [ ] Confirm the actual repository and inspect existing code before applying this plan.
- [ ] Confirm team size, owner for each module and realistic milestone dates.
- [ ] Confirm MVP launch geography, inventory type and first customer segment.
- [ ] Confirm booking approval/payment timing, hold expiry and cancellation/refund rules.
- [ ] Confirm numeric load-test targets (concurrent users, requests per second, p95 latency and acceptable error rate).
- [ ] Confirm production hosting providers, budget and payment-provider account readiness.
- [ ] Confirm release approval, support hours and incident-response owner.

## 6.1 Required engineering sequence and release safeguards

Implement in dependency order: repository/Docker Compose/config/logging/health/CI; PostgreSQL and Prisma migrations; authentication and role/object authorization; property/room/inventory management and verification; search/pagination/indexes; transactional booking state machine and hold-expiry worker; Razorpay sandbox orders, signature verification, idempotency, refunds and reconciliation; BullMQ notifications/retries; then security, restore, load, staging smoke and rollback drills.

Do not mark booking/payment complete until concurrent booking attempts, duplicate/out-of-order webhooks, payment after hold expiry, failed notification, repeated expiry jobs and reconciliation discrepancies have regression tests.
