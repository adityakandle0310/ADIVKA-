# ADIVKA Implementation Plan

## 1. Delivery Approach

ADIVKA will be developed as a modular monolith using the technology stack defined in `design/technology.md`.

The system consists of:

- Next.js + React frontend.
- NestJS REST API.
- PostgreSQL database.
- Prisma ORM and migrations.
- Redis for caching and coordination.
- BullMQ for background processing.
- Cloudinary for property media.
- Razorpay for payment processing.
- Managed authentication/session tooling.
- Docker Compose for local development.
- GitHub Actions for CI/CD.

Development will follow incremental delivery. Each phase must produce a working, tested and documented increment.

### Engineering principles

1. Preserve existing Git history and repository structure.
2. Inspect existing code before creating or replacing application modules.
3. Follow the approved technology baseline.
4. Keep business logic in clearly separated modules.
5. Use database transactions for critical booking and inventory operations.
6. Never trust frontend payment confirmation.
7. Maintain idempotency for payment and background-job processing.
8. Write automated tests continuously.
9. Keep `main` stable through feature branches and reviewed changes.
10. Preserve all approved requirements, even when their implementation is scheduled for a later phase.

---

## 2. Phase 1 — Foundation and Core Marketplace

### Objective

Establish the development environment and implement the minimum functional marketplace covering owner onboarding, property publishing, guest discovery, booking, inventory, payments and booking visibility.

### 2.1 Repository and Development Environment

- [ ] Inspect existing repository structure and existing application code.
- [ ] Confirm the package manager and supported runtime versions.
- [ ] Establish or adapt the monorepo structure.
- [ ] Configure TypeScript.
- [ ] Configure pnpm and lockfile.
- [ ] Configure linting and formatting.
- [ ] Configure environment variable validation.
- [ ] Create safe `.env.example` files.
- [ ] Configure Docker Compose.
- [ ] Start local PostgreSQL and Redis services.
- [ ] Configure development scripts.
- [ ] Add initial README and setup instructions.
- [ ] Configure GitHub Actions for basic linting, type checking and builds.

Suggested structure:

```text
ADIVKA/
├── apps/
│   ├── web/
│   ├── api/
│   └── worker/
├── packages/
│   ├── shared-types/
│   ├── validation/
│   └── config/
├── prisma/
├── infrastructure/
├── docs/
├── design/
├── docker-compose.yml
└── README.md
```

Adapt the existing repository instead of blindly recreating files.

### 2.2 Database and Data Model

- [ ] Configure PostgreSQL.
- [ ] Configure Prisma ORM.
- [ ] Create initial Prisma schema.
- [ ] Configure repeatable database migrations.
- [ ] Define relationships and constraints.
- [ ] Create development seed data.
- [ ] Implement database transaction conventions.

Core entities:

- User
- OwnerProfile
- Property
- PropertyVerification
- RoomType
- InventoryDay
- RatePlan
- Booking
- Payment
- Refund
- CommissionRule
- BookingEvent
- AuditEvent

Additional entities should be introduced when their corresponding modules are implemented:

- Wishlist
- Coupon
- Review
- Notification
- SupportTicket
- Payout

All financial values must use integer minor units, with explicit currency. Timestamps should be stored consistently in UTC, while property-local dates must be handled explicitly.

### 2.3 Authentication and Authorization

- [ ] Integrate managed authentication or an approved session library.
- [ ] Implement guest, owner and admin roles.
- [ ] Implement account and contact verification.
- [ ] Implement secure session handling.
- [ ] Implement account recovery.
- [ ] Implement role-based authorization.
- [ ] Implement resource-level ownership checks.
- [ ] Protect administrative endpoints.
- [ ] Test unauthorized access scenarios.

### 2.4 Owner and Property Management

- [ ] Implement owner registration.
- [ ] Implement owner profile management.
- [ ] Implement property creation and editing.
- [ ] Implement room-type management.
- [ ] Implement amenities and property policies.
- [ ] Integrate Cloudinary image uploads.
- [ ] Implement property verification workflow.
- [ ] Implement admin approval and publication.
- [ ] Prevent unverified or unpublished properties from appearing publicly.
- [ ] Maintain audit events for verification and publication decisions.

### 2.5 Guest Discovery and Search

- [ ] Implement public property listing.
- [ ] Implement property detail pages.
- [ ] Implement destination-based search.
- [ ] Implement date and guest-count search.
- [ ] Implement basic filters and sorting.
- [ ] Implement pagination.
- [ ] Add appropriate database indexes.
- [ ] Display room details, amenities, policies and transparent pricing.
- [ ] Ensure unpublished properties are excluded from public search.

### 2.6 Booking and Inventory Management

- [ ] Implement availability validation.
- [ ] Implement server-side price calculation.
- [ ] Implement transaction-safe inventory holds.
- [ ] Implement hold expiration.
- [x] Implement booking state machine.
- [x] Implement instant-confirmation mode.
- [x] Implement owner-approval mode with a two-hour hold and 15-minute payment window.
- [x] Validate inventory holds before approval and again before confirmation.
- [x] Implement booking history and status visibility.
- [x] Record important booking state transitions.

Mandatory booking sequence:

**Instant-confirmation mode**

1. Guest selects property, room, dates and guests.
2. Backend validates availability and pricing.
3. Backend creates an expiring inventory hold.
4. Backend creates a Razorpay order.
5. Guest completes payment.
6. Backend verifies payment.
7. Backend revalidates inventory.
8. Booking becomes `CONFIRMED`.

**Owner-approval mode**

1. Guest selects property, room, dates and guests.
2. Backend validates the request and records it as `PENDING_OWNER_APPROVAL` without creating a payment order or collecting payment.
3. The property's owner or an administrator approves or rejects within exactly two hours while the inventory hold is active.
4. On approval, backend transactionally extends the hold by 15 minutes, creates a payment record, and notifies the guest; the Razorpay order is created when the guest starts payment.
5. Booking becomes `CONFIRMED` only after server-side verification of captured payment and inventory validation.
6. Rejection or two-hour timeout releases the hold. Payment timeout expires the booking/payment and releases the hold exactly once.
7. Late authorizations/captures and inventory mismatches route to payment review and cannot confirm the booking.

The authorization/capture strategy for owner-approved bookings must be validated with Razorpay and applicable legal requirements. Do not assume unsupported payment-provider behavior.

### 2.7 Payment Integration

- [ ] Configure Razorpay sandbox.
- [ ] Implement server-side order creation.
- [ ] Implement payment verification.
- [ ] Implement webhook signature verification.
- [ ] Implement idempotency.
- [ ] Maintain separate booking and payment states.
- [ ] Record payment events.
- [ ] Handle failed and duplicate webhook events.
- [ ] Implement basic payment reconciliation.
- [ ] Implement refund records and provider references.
- [ ] Never confirm bookings from browser redirects alone.

### 2.8 Commission Management

- [ ] Implement configurable commission rules.
- [ ] Record commission rule version.
- [ ] Define calculation basis.
- [ ] Calculate applicable commission during booking processing.
- [ ] Store the applicable commission snapshot per booking.
- [ ] Record commission amounts and currency.
- [ ] Audit commission rule changes.
- [ ] Prevent future rule changes from rewriting historical booking commission.

### 2.9 Wishlist, Notifications and Support

- [ ] Implement guest wishlist creation and removal.
- [ ] Implement essential booking notifications.
- [ ] Integrate transactional email provider.
- [ ] Implement notification job processing.
- [ ] Implement basic support-ticket creation.
- [ ] Implement support-ticket status and response handling.
- [ ] Restrict support access according to assigned roles.

### Phase 1 Deliverables

- Working local development environment.
- Database schema and migrations.
- Authentication and authorization.
- Guest, owner and admin core interfaces.
- Property creation and verification.
- Search and property details.
- Booking and inventory management.
- Razorpay sandbox integration.
- Commission snapshot foundation.
- Wishlist and basic support capability.
- Essential notifications.
- Initial automated tests.
- API documentation.
- Deployable staging environment.

### Phase 1 Exit Criteria

- [ ] Guest can discover and book a published property.
- [ ] Owner can manage properties, rooms and inventory.
- [ ] Admin can verify and publish properties.
- [x] Both booking modes work correctly in automated service and PostgreSQL inventory tests.
- [x] Payment is verified server-side before confirmation.
- [x] Owner-approval bookings remain pending until approval or timeout.
- [x] Inventory concurrency tests prevent overselling in both modes.
- [x] Duplicate and out-of-order webhooks do not duplicate confirmation or revive expired bookings.
- [ ] Commission snapshots are stored correctly.
- [ ] Wishlist and support workflows function.
- [ ] Unauthorized resource access is rejected.
- [ ] Staging environment is reproducible.

---

## 3. Phase 2 — Feature Expansion and Operational Hardening

### Objective

Improve reliability, operational control, financial workflows, customer support and marketplace functionality.

### 3.1 Security and API Hardening

- [ ] Implement endpoint-specific rate limiting.
- [ ] Configure Redis-backed rate limiting.
- [ ] Configure request body limits.
- [ ] Configure pagination maximums.
- [ ] Configure API timeouts.
- [ ] Improve centralized error handling.
- [ ] Strengthen input validation.
- [ ] Review CORS and CSRF protections where applicable.
- [ ] Configure security headers.
- [ ] Review session and cookie settings.
- [ ] Implement dependency security scanning.
- [ ] Resolve critical and high security findings.

### 3.2 Background Processing

- [ ] Implement BullMQ worker.
- [ ] Implement inventory-hold expiration jobs.
- [ ] Implement notification retry jobs.
- [ ] Implement payment reconciliation jobs.
- [ ] Implement refund-processing jobs.
- [ ] Implement authorized payout execution jobs with idempotency and safe retry handling.
- [ ] Implement payout provider reconciliation jobs and record discrepancies for authorized review.
- [ ] Implement failed-job handling.
- [ ] Configure retry and backoff policies.
- [ ] Implement operational visibility for failed jobs.
- [ ] Ensure repeated jobs are safe and idempotent.

### 3.3 Payment and Financial Operations

- [ ] Expand payment reconciliation.
- [ ] Implement approved cancellation and refund workflows.
- [ ] Handle provider failures and delayed webhook events.
- [ ] Implement refund status tracking.
- [ ] Implement owner payout records and workflow.
- [ ] Implement settlement reporting.
- [ ] Expand commission reporting.
- [ ] Implement financial audit trails.
- [ ] Validate India-specific tax, KYC and payout requirements.

Payout functionality must not be activated in production until provider, compliance and settlement requirements are validated.

### 3.4 Guest Experience Expansion

- [ ] Improve search filters and sorting.
- [ ] Improve search performance.
- [ ] Expand wishlist experience.
- [ ] Implement reviews for eligible completed bookings.
- [ ] Implement review moderation.
- [ ] Improve notification preferences.
- [ ] Expand booking cancellation visibility.
- [ ] Improve support and dispute handling.

### 3.5 Owner Experience Expansion

- [ ] Implement booking and occupancy analytics.
- [ ] Implement revenue summaries.
- [ ] Improve inventory management.
- [ ] Improve pricing management.
- [ ] Implement owner payout visibility.
- [ ] Implement verification recheck workflows.
- [ ] Implement owner booking performance reports.

### 3.6 Admin and Operations Expansion

- [ ] Implement advanced support/dispute management.
- [ ] Implement expanded financial reports.
- [ ] Improve commission configuration controls.
- [ ] Implement promotion and coupon management.
- [ ] Improve moderation tools.
- [ ] Improve audit-event inspection.
- [ ] Implement operational dashboards.
- [ ] Implement verification evidence access controls.

### 3.7 Monitoring and Reliability

- [ ] Integrate Sentry.
- [ ] Implement structured logs.
- [ ] Implement request and correlation IDs.
- [ ] Implement health checks.
- [ ] Configure operational alerts.
- [ ] Monitor API and database performance.
- [ ] Measure background-job failures.
- [ ] Test database backup and restoration.
- [ ] Document incident-response procedures.

### Phase 2 Deliverables

- Hardened API and web application.
- Operational background worker.
- Improved payment reconciliation and refunds.
- Expanded owner and admin reporting.
- Support and dispute workflows.
- Review and moderation functionality.
- Monitoring and alerting.
- Security assessment.
- Backup and recovery procedures.

### Phase 2 Exit Criteria

- [ ] Background jobs retry safely.
- [ ] Provider failures do not corrupt booking state.
- [ ] Refund and reconciliation workflows are tested.
- [ ] Rate limiting works across API instances.
- [ ] Owner and admin access controls are verified.
- [ ] Financial records are auditable.
- [ ] Critical/high security findings are resolved or formally risk-accepted.
- [ ] Core booking functionality remains stable.

---

## 4. Phase 3 — Testing and Quality Assurance

### Objective

Establish confidence in application correctness, business rules, security, performance and production readiness.

Testing must begin during Phase 1 and continue throughout development. Phase 3 consolidates and expands the complete quality programme.

### 4.1 Unit Testing

- [ ] Test pricing calculations.
- [ ] Test availability calculations.
- [ ] Test inventory-hold logic.
- [ ] Test booking state transitions.
- [ ] Test payment state transitions.
- [ ] Test refund calculations and states.
- [ ] Test commission calculations.
- [ ] Test authorization policies.
- [x] Test exact owner-approval and payment deadlines, retries, idempotency, and stale worker candidates.
- [ ] Test notification and job logic.

### 4.2 Integration Testing

- [ ] Test PostgreSQL transactions.
- [ ] Test Prisma database constraints.
- [ ] Test concurrent booking attempts.
- [ ] Test inventory-hold expiration.
- [ ] Test Redis integration.
- [ ] Test BullMQ job retries.
- [ ] Test payment-provider integration in sandbox.
- [ ] Test Cloudinary integration.
- [ ] Test authentication and authorization boundaries.

### 4.3 Booking and Payment Scenario Testing

- [ ] Successful instant booking.
- [x] Owner request is held and transitions to payment pending after approval.
- [x] Owner rejects booking and inventory is released once.
- [x] Two-hour approval and 15-minute payment expiries release inventory idempotently.
- [ ] Inventory becomes unavailable before approval.
- [ ] Payment succeeds after inventory hold expires.
- [ ] Payment fails.
- [ ] Duplicate webhook arrives.
- [ ] Webhooks arrive out of order.
- [ ] Invalid webhook signature.
- [ ] Refund succeeds.
- [ ] Refund fails or remains pending.
- [ ] Reconciliation detects a discrepancy.
- [ ] Notification delivery fails.
- [ ] Hold-expiration job executes more than once.

### 4.4 Financial Testing

- [ ] Verify commission calculation.
- [ ] Verify commission snapshot immutability.
- [ ] Verify commission rule version.
- [ ] Verify refund financial records.
- [ ] Verify payout and settlement records.
- [ ] Verify financial report authorization.
- [ ] Verify currency and minor-unit calculations.

### 4.5 End-to-End Testing

Use Playwright for critical journeys:

- [ ] Guest registration and login.
- [ ] Guest property search.
- [ ] Property detail and availability.
- [ ] Wishlist operations.
- [ ] Guest booking and payment.
- [ ] Owner property creation.
- [ ] Owner booking approval.
- [ ] Admin property verification.
- [ ] Support-ticket creation and handling.
- [ ] Admin financial and operational views.

### 4.6 Performance and Security Testing

- [ ] Load-test search endpoints.
- [ ] Load-test booking endpoints.
- [ ] Measure database query performance.
- [ ] Test realistic booking concurrency.
- [ ] Test API rate limiting.
- [ ] Test access-control boundaries.
- [ ] Test upload restrictions.
- [ ] Test webhook security.
- [ ] Test backup restoration.
- [ ] Conduct security review.

### 4.7 CI/CD

Configure GitHub Actions to run:

- [ ] Lint checks.
- [ ] Type checks.
- [ ] Unit tests.
- [ ] Integration tests.
- [ ] Application builds.
- [ ] Dependency/security checks.
- [ ] Required pull-request checks.

Target at least 80% coverage for critical backend business logic, with exceptions documented. Meaningful behavior and branch coverage are more important than a global coverage number.

### Phase 3 Deliverables

- Unit and integration test suites.
- End-to-end test suites.
- CI pipeline.
- Security assessment.
- Performance report.
- Backup restoration evidence.
- Release candidate.
- Known-issues report.

### Phase 3 Exit Criteria

- [ ] CI passes.
- [ ] Critical user journeys pass.
- [ ] Critical backend business logic meets the agreed coverage target.
- [ ] No release-blocking defects remain.
- [ ] No unresolved critical/high security findings remain without documented risk acceptance.
- [ ] Load-test targets are met.
- [ ] Backup restoration is demonstrated.
- [ ] Release candidate is documented.

---

## 5. Phase 4 — Deployment, Pilot and Iteration

### Objective

Release ADIVKA to a controlled pilot, collect real-world feedback, and improve the platform based on measured evidence.

### 5.1 Production Preparation

- [ ] Finalize README and development setup documentation.
- [ ] Finalize API documentation.
- [ ] Prepare guest and owner usage documentation.
- [ ] Prepare privacy policy and terms.
- [ ] Finalize cancellation and refund policies.
- [ ] Complete owner policy documentation.
- [ ] Obtain appropriate legal and compliance review.
- [ ] Configure production domain and TLS.
- [ ] Configure production secrets.
- [ ] Configure production PostgreSQL and Redis.
- [ ] Configure backups and restoration procedures.
- [ ] Configure monitoring and alerts.
- [ ] Configure production payment-provider settings.
- [ ] Verify production webhook URLs.
- [ ] Prepare rollback procedures.

### 5.2 Controlled Pilot

- [ ] Select initial launch geography.
- [ ] Select pilot property owners.
- [ ] Verify initial property inventory.
- [ ] Configure support and incident escalation.
- [ ] Run internal booking tests.
- [ ] Run production smoke tests.
- [ ] Release to a limited guest cohort.
- [ ] Monitor payment and booking failures.
- [ ] Monitor owner response times.
- [ ] Monitor listing accuracy and support issues.
- [ ] Collect guest and owner feedback.

### 5.3 Continuous Improvement

- [ ] Review booking conversion.
- [ ] Review payment success/failure rates.
- [ ] Review owner response times.
- [ ] Review cancellations and refunds.
- [ ] Review listing mismatch reports.
- [ ] Review support costs.
- [ ] Review guest retention.
- [ ] Review owner retention.
- [ ] Review contribution margin per booking.
- [ ] Prioritize improvements based on evidence.
- [ ] Test every improvement before deployment.
- [ ] Expand inventory or geography only when operational capacity supports it.

### Phase 4 Deliverables

- Production pilot.
- Deployment and rollback runbook.
- Support and incident-response procedures.
- Complete documentation.
- Pilot performance report.
- Prioritized improvement backlog.

### Phase 4 Exit Criteria

- [ ] Production smoke tests pass.
- [ ] Deployment and rollback procedures work.
- [ ] Support responsibilities are assigned.
- [ ] Pilot metrics are collected.
- [ ] Known risks and limitations are documented.
- [ ] Product goals are evaluated using real evidence.

---

## 6. Required Engineering Sequence

Follow this dependency order while adapting to the actual repository:

1. Inspect repository and existing application.
2. Configure runtime, pnpm, TypeScript and Docker Compose.
3. Configure PostgreSQL, Redis and environment validation.
4. Configure Prisma schema and migrations.
5. Implement authentication and authorization.
6. Implement owner and property management.
7. Implement room types, pricing and inventory.
8. Implement search and property discovery.
9. Implement booking state machine and inventory holds.
10. Implement Razorpay sandbox integration.
11. Implement payment verification and webhook idempotency.
12. Implement instant and owner-approval workflows.
13. Implement commission snapshots.
14. Implement wishlist and essential support.
15. Implement notifications and background jobs.
16. Implement owner and admin reporting.
17. Expand refunds, payouts and reconciliation.
18. Complete testing, security and performance hardening.
19. Deploy staging and validate production readiness.
20. Launch a controlled pilot.

This sequence expresses dependencies, not permission to postpone tests, security, or documentation until the end.

---

## 7. Definition of Done for Every Feature

A feature is complete only when:

- [ ] Requirements are identified and understood.
- [ ] Backend implementation is complete.
- [ ] Frontend integration is complete where applicable.
- [ ] Database changes include migrations.
- [ ] Authorization rules are implemented.
- [ ] Input validation is implemented.
- [ ] Relevant unit and integration tests pass.
- [ ] API documentation is updated.
- [ ] Errors are handled safely.
- [ ] Audit requirements are satisfied.
- [ ] Code passes linting and type checks.
- [ ] Changes are reviewed and documented.

Financial, booking, verification and administrative features require additional negative-path and audit testing.

---

## 8. Repository and Git Workflow

- Work on a dedicated feature branch for each significant task.
- Keep commits focused and meaningful.
- Do not overwrite existing work without reviewing it.
- Run tests and checks before merging.
- Review Git diffs before staging.
- Never force-push to shared `main`.
- Preserve existing repository history.
- Keep secrets and real payment credentials out of Git.
- Merge only after the required checks pass.

---

## 9. Assumptions and Open Decisions

- [ ] Confirm existing application structure and implementation.
- [ ] Confirm team size and task ownership.
- [ ] Confirm milestone dates after repository inspection.
- [ ] Confirm initial launch geography.
- [ ] Confirm property categories.
- [ ] Confirm booking hold duration.
- [ ] Confirm payment authorization/capture strategy with Razorpay.
- [ ] Confirm cancellation and refund rules.
- [ ] Confirm commission percentage and calculation basis.
- [ ] Confirm tax, KYC and payout requirements.
- [ ] Confirm production hosting and infrastructure budget.
- [ ] Confirm performance targets and expected initial workload.
- [ ] Confirm support operating hours and incident ownership.

---

## 10. Final Implementation Direction

ADIVKA will be implemented using the technology stack specified in `design/technology.md`.

The project will prioritize:

1. Correct booking and inventory behavior.
2. Secure and verifiable payment processing.
3. Owner and property trust.
4. Transparent pricing and commission handling.
5. Reliable customer and owner experiences.
6. Administrative and financial control.
7. Automated testing and operational reliability.

The four implementation phases provide a delivery roadmap. All approved business and functional requirements remain traceable, even when individual capabilities are scheduled for later phases.

No technology change or business-rule change should be introduced without an explicit documented decision.
