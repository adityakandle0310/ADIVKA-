# ADIVKA — Testing and Quality Assurance Plan

**Document status:** Requirements baseline v1.1
**Business decisions:** Confirmed 2026-12-01
**Testing architecture:** Next.js, React, NestJS, PostgreSQL, Prisma, Redis, and approved managed authentication provider

## Confirmed Business Decisions

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their properties subject to ADIVKA policies and administrator oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. Each property or applicable booking policy must define the confirmation mode, and the backend must enforce it.
- **Revenue model:** Commission on bookings. Commission rates and calculation bases must be configurable by authorized administrators and snapshotted on each booking. Owner subscription revenue is not part of the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Quality Goals

The testing strategy must verify that:

1. Guest, owner, administrator, support, and finance workflows operate correctly.
2. Authentication and authorization controls are enforced on the server.
3. Property ownership and booking access restrictions cannot be bypassed.
4. Inventory cannot be oversold during concurrent booking attempts.
5. Booking confirmation follows the configured confirmation mode.
6. Payment and refund states are based on verified provider information.
7. Commission calculations and historical booking snapshots remain correct.
8. Failures, retries, and duplicate requests are handled safely.
9. Personal and financial information is protected.
10. The application performs reliably under expected marketplace workloads.

## 2. Testing Levels and Tools

| Testing level | Suggested tools | Scope |
|---|---|---|
| Unit testing | Jest or Vitest | Business logic, validators, pricing, state transitions |
| API integration | Jest or Vitest + Supertest | NestJS controllers, services, guards, database interactions |
| Database integration | Prisma + PostgreSQL test database | Constraints, relations, transactions, migrations |
| Frontend component | React Testing Library | Components, forms, loading and error states |
| Frontend integration | React Testing Library | Next.js page and workflow integration |
| End-to-end | Playwright | Guest, owner, and administrator journeys |
| API exploration | Postman or equivalent | Manual API and provider integration verification |
| Security | Dependency and secret scanners | Vulnerabilities, secrets, configuration, authorization |
| Performance | Approved load-testing tool | Search, booking, API, and database performance |

Tool selection must remain compatible with the approved technology stack.

Use the same supported test framework consistently where practical, without preventing specialized tools for particular testing requirements.

## 3. Unit Testing

Unit tests must cover individual functions and services without requiring the complete application environment.

Required areas:

- Input validation and normalization.
- Booking eligibility rules.
- Check-in and check-out date validation.
- Occupancy and room quantity validation.
- Price calculations.
- Tax and fee calculations.
- Discount and coupon calculations.
- Commission calculations.
- Monetary rounding and currency handling.
- Booking state transitions.
- Payment and refund state transitions.
- Owner verification rules.
- Authorization policies.
- Approval deadline calculations.
- Inventory availability calculations.
- Idempotency behavior.

Tests must cover valid input, invalid input, boundary values, and expected failure cases.

Financial calculations must use precise decimal handling rather than floating-point assumptions.

## 4. API Integration Testing

Use NestJS API integration tests with Supertest and the selected test framework.

Test:

- Request validation and error handling.
- Authentication and session validation.
- Authorization guards and resource ownership.
- Role-based access control.
- Property creation and management.
- Owner verification and property publication.
- Owner application resubmission from `REJECTED` and `NEEDS_INFORMATION`, including duplicate/concurrent resubmissions, approved/pending rejection, preserved review history, and owner-only HTTP access.
- Search and availability endpoints.
- Pricing and coupon validation.
- Booking creation and cancellation.
- Owner approval and rejection.
- Payment order creation.
- Payment verification.
- Refund processing.
- Commission administration.
- Support and notification endpoints.
- Administrative reporting.
- Audit event creation.

Verify that protected endpoints reject unauthenticated users and users without the required permissions.

## 5. Database and Prisma Testing

Use an isolated PostgreSQL test database.

Required tests:

- Prisma model and relation behavior.
- Foreign-key integrity.
- Unique constraints.
- Nullable and required field validation.
- Database-level check constraints.
- Booking and payment transaction behavior.
- Inventory locking and concurrent updates.
- Multi-night inventory reservation.
- Transaction rollback on failure.
- Idempotency record uniqueness.
- Payment webhook event deduplication.
- Historical booking snapshot preservation.
- Migration execution.
- Migration recovery procedures where practical.
- Database backup and restoration.

Redis and BullMQ integration tests must verify job creation, retry behavior, failure handling, and idempotent execution.

Do not rely exclusively on mocked database tests for booking or financial correctness.

## 6. Authentication and Authorization Testing

### Authentication

Test:

- Valid login and logout.
- Invalid login.
- Duplicate registration.
- Required contact verification.
- Account recovery.
- Expired or revoked sessions.
- Invalid or malformed session credentials.
- Session invalidation after account suspension.
- Authentication rate limiting.
- Provider integration failures.

Password reset and session lifecycle behavior must be tested according to the selected managed authentication provider's supported implementation.

Do not create tests that assume ADIVKA independently issues or manages authentication tokens unless that is explicitly part of the approved integration.

### Authorization

Test:

- Guest cannot access owner or administrator endpoints.
- Owner A cannot view or modify Owner B's property.
- Owner cannot manage another owner's inventory or rates.
- Guest cannot access another guest's booking.
- Owner cannot approve or reject another owner's booking.
- Support personnel cannot perform finance-only actions.
- Finance personnel cannot perform unauthorized administrative actions.
- Ordinary users cannot grant themselves elevated roles.
- Suspended owners cannot publish or manage restricted resources.
- Administrator actions generate audit records.

Test authorization at the API/service boundary, not only in the frontend.

## 7. Frontend and Component Testing

Use React Testing Library for UI component and integration tests.

Test:

- Registration and login forms.
- Property search and filters.
- Availability display.
- Pricing and booking summaries.
- Guest information forms.
- Payment initiation and status display.
- Owner property-management screens.
- Owner booking-approval screens.
- Administrative dashboards.
- Loading and empty states.
- Validation errors.
- API failure messages.
- Responsive behavior for supported screen sizes.

Verify that the frontend does not independently decide booking confirmation or payment success.

The interface must display booking and payment states returned by the trusted backend.

## 8. Search, Availability, and Pricing Tests

Test:

- Check-out date must be later than check-in date.
- Invalid occupancy and room quantities are rejected.
- Property timezone and date interpretation are consistent.
- No inventory for one night makes the requested multi-night stay unavailable.
- Inventory updates are reflected in subsequent availability checks.
- Price is calculated server-side.
- Client-submitted prices and discounts cannot override backend calculations.
- Taxes, fees, discounts, currency, and rounding are calculated correctly.
- Inactive or invalid rate plans cannot be booked.
- Coupon validity and usage limits are enforced.
- Booking snapshots preserve the applicable prices and policies.

## 9. Booking and Inventory Testing

### 9.1 Booking Creation

Test:

- Successful booking creation.
- Invalid booking request.
- Missing guest or property information.
- Inventory exhausted between search and checkout.
- Invalid rate plan.
- Invalid confirmation mode.
- Duplicate submission with the same idempotency key.
- Retry after a temporary failure.
- Booking expiration.
- Cancellation and inventory release.

### 9.2 Inventory Concurrency

Test:

- Two guests attempting to reserve the final available unit.
- Multiple concurrent bookings for the same room type.
- Concurrent reservations across multiple nights.
- One night becoming unavailable during a multi-night reservation.
- Database transaction rollback after an inventory update failure.
- Duplicate booking requests.
- Temporary inventory hold expiry.
- Inventory release after rejection or timeout.

Acceptance requirement: concurrent booking tests must demonstrate that unavailable room units cannot be oversold.

### 9.3 Instant Confirmation

Test:

- Payment verification succeeds and inventory is available.
- Payment verification succeeds but inventory revalidation fails.
- Payment verification fails.
- Payment is delayed.
- Duplicate successful payment webhook.
- Browser redirects to success without verified payment.
- Invalid payment amount or currency.

Acceptance requirement: a booking configured for `INSTANT` becomes confirmed only after successful server-side payment verification and inventory validation.

### 9.4 Owner Approval

Test:

- Booking enters `PENDING_OWNER_APPROVAL`, has no payment record, and holds inventory for exactly two hours.
- Payment verification succeeds but the owner has not approved.
- Correct property owner or administrator approves within the deadline; another owner and a guest are rejected.
- Duplicate owner decision does not create another payment record or extend the deadline.
- Owner rejection releases inventory exactly once.
- Approval at the exact two-hour cutoff is rejected; expiry at the cutoff is idempotent.
- Approval creates a 15-minute payment deadline and keeps inventory held.
- Payment expiry at the exact 15-minute cutoff expires booking/payment and releases inventory once.
- Verified owner-approved capture confirms only within the payment window; late capture/authorization goes to review.
- Duplicate and out-of-order provider events and delayed/retried worker scans do not revive or double-process the booking.
- Two simultaneous requests for the last room cannot oversell inventory in either booking mode.
- All seven approved categories validate; an unsupported category is rejected.

Acceptance requirement: a booking configured for `OWNER_APPROVAL` remains pending until an authorized decision within two hours. Inventory is held until rejection/timeout or for the 15-minute post-approval payment window. The booking becomes confirmed only after server-side Razorpay verification of captured payment and valid inventory.

## 10. Payment, Webhook, and Refund Testing

### Payment

Test:

- Successful payment.
- Failed payment.
- Pending payment.
- Delayed payment confirmation.
- Incorrect amount.
- Incorrect currency.
- Invalid payment signature.
- Duplicate payment attempt.
- Payment success after inventory hold expiry.
- Payment-provider outage.
- Payment reconciliation.

### Webhooks

Test:

- Valid provider signature.
- Invalid provider signature.
- Duplicate webhook delivery.
- Replayed event.
- Out-of-order events.
- Delayed webhook.
- Temporary processing failure.
- Retry after failure.
- Duplicate event identifiers.
- Idempotent state transitions.

### Refunds

Test:

- Successful full refund.
- Successful partial refund, if supported by the finalized policy.
- Refund failure.
- Refund retry.
- Duplicate refund request.
- Refund amount exceeding the eligible amount.
- Multiple refund attempts.
- Delayed provider refund confirmation.
- Refund reconciliation.
- Refund audit record creation.

Acceptance requirement: no duplicate payment, refund, or financial action may result from duplicate requests or provider event deliveries.

## 11. Commission and Financial Testing

Test:

- Commission calculated using the active approved rule.
- Correct commission calculation basis.
- Correct currency and decimal precision.
- Commission rate snapshot.
- Commission basis snapshot.
- Commission amount snapshot.
- Commission rule/version snapshot.
- Commission rule changed after booking creation.
- Historical booking retains original commission terms.
- Unauthorized commission modification is rejected.
- Payout calculation uses recorded eligible booking data.
- Financial adjustments are auditable.
- Unauthorized refund and payout attempts are rejected.

**Additional payout lifecycle tests:**

- Payout creation includes only eligible bookings belonging to the correct owner.
- Duplicate payout creation requests do not create duplicate settlement records.
- Duplicate payout adjustment requests do not apply the same financial adjustment more than once.
- Payout gross, commission, adjustment, and net amounts are calculated consistently.
- Payout items reference the correct payout, booking, and owner.
- A booking allocation cannot be settled more than once beyond the permitted settlement amount.
- Partial settlement behavior follows the finalized settlement policy.
- Payout approval is restricted to authorized finance roles.
- Payout execution is rejected unless the required approval conditions are satisfied.
- Duplicate payout execution requests do not create duplicate transfers.
- Concurrent payout requests cannot allocate the same eligible booking amount more than permitted.
- Failed payout execution supports controlled retries without duplicate financial effects.
- Payout provider references and execution outcomes are recorded correctly.
- Payout completion and failure events are recorded in the audit history.
- Payout adjustments require authorization and a documented reason.
- Adjustment currency and amount validation is enforced.
- Completed payout records cannot be silently modified or executed again.
- Owners cannot retrieve another owner's payout, payout items, or adjustments.
- Unauthorized users cannot create, approve, execute, or adjust payouts.
- Payout reconciliation identifies differences between internal records and provider records.
- Refunds, cancellations, and post-settlement adjustments follow the finalized financial policy.



Acceptance requirement: changing a commission rule must never silently modify commission values on existing bookings.

## 12. Owner and Administrator Testing

Test:

- Owner registration.
- Owner verification submission.
- Document upload and access restrictions.
- Verification approval and rejection.
- Property creation.
- Property submission for moderation.
- Property publication restrictions.
- Inventory and rate updates.
- Booking approval and rejection permissions.
- Owner suspension.
- Commission administration.
- Finance and payout permissions.
- Administrative reporting restrictions.
- Audit event creation.

Only approved owners may publish properties or receive eligible payouts.

## 13. Security Testing

Include:

- Role and resource-level authorization tests.
- IDOR tests.
- Authentication and session security tests.
- Rate-limit tests.
- Input validation tests.
- SQL injection tests.
- XSS and CSRF tests, where applicable.
- SSRF tests.
- Unsafe file upload tests.
- Webhook signature and replay tests.
- Secret scanning.
- Dependency vulnerability scanning.
- Sensitive-data logging checks.
- API security header and CORS checks.
- Database access restrictions.
- Privileged operation audit checks.

Security tests must follow `docs/09-Security-Requirements.md`.

## 14. Performance and Reliability Testing

Evaluate:

- Property search response time.
- Availability query performance.
- Booking API response time.
- Database query performance.
- Concurrent booking throughput.
- Payment webhook processing.
- Background job processing.
- Redis availability and retry behavior.
- External provider timeouts.
- Database connection limits.
- Error rates under expected workloads.

Define measurable performance targets before production load testing.

Test recovery from:

- Database connection failure.
- Redis interruption.
- Payment-provider timeout.
- Email delivery failure.
- Background worker failure.
- Duplicate job execution.
- Temporary network interruption.

The application must recover without corrupting booking, payment, or financial state.

## 15. Test Data and Test Environment

### Test Data

Use synthetic data for:

- Guests.
- Property owners.
- Administrators.
- Properties.
- Room types.
- Rate plans.
- Inventory.
- Bookings.
- Payments.
- Refunds.
- Coupons.
- Commission rules.

Never use real customer payment credentials or unnecessary personal information in development or automated tests.

Use provider sandbox credentials for payment integration tests.

### Environments

| Environment | Purpose |
|---|---|
| Local | Developer testing with local services |
| CI | Automated tests using isolated test databases and mocked/sandbox integrations |
| Staging | Production-like configuration with provider test mode |
| Production | Restricted, monitored, backed-up live environment |

Environment configuration and credentials must remain separate.

## 16. Continuous Integration and Test Automation

GitHub Actions must run the appropriate automated quality checks.

Recommended pipeline:

1. Install dependencies using the approved package manager.
2. Run formatting and lint checks.
3. Run TypeScript type checks.
4. Validate Prisma schema and migrations.
5. Run unit tests.
6. Run API and database integration tests.
7. Run frontend component tests.
8. Run security and secret scanning.
9. Build the Next.js frontend and NestJS API.
10. Run selected end-to-end tests where the environment supports them.

Critical failures must prevent promotion to the next deployment stage.

Test results must be traceable to the corresponding commit and build.

## 17. Release Gates

A release is eligible for approval only when:

- All required critical tests pass.
- No unresolved critical or high security findings remain without formally approved mitigation.
- Booking concurrency tests demonstrate no overselling.
- Both confirmation modes pass their critical workflows.
- Payment verification and webhook tests pass.
- Refund and reconciliation tests pass.
- Commission snapshot tests pass.
- Owner authorization and publication restrictions pass.
- Database migrations have been validated.
- Backup and recovery procedures have been verified.
- Monitoring and alerting are active.
- Deployment and rollback procedures are documented.
- Required India-specific operational and compliance checks have been reviewed.

## 18. Defect Severity

| Severity | Definition | Examples |
|---|---|---|
| Critical | Data exposure, unauthorized financial action, double booking, payment integrity failure | Unauthorized refund, duplicate charge, cross-user sensitive data exposure |
| High | Core booking or owner workflow unavailable | Booking confirmation failure, owner cannot manage eligible properties |
| Medium | Major feature defect with a reasonable workaround | Incorrect non-critical reporting display |
| Low | Cosmetic or minor usability issue | Minor layout or wording defect |

Critical and high-severity defects must be resolved or receive formally approved mitigation before release.

## 19. Requirements Traceability

Every requirement ID in the Software Requirements Specification must map to one or more test cases.

Maintain a test record containing:

- Requirement ID.
- Test case ID.
- Test description.
- Expected result.
- Actual result.
- Test status.
- Build or commit reference.
- Test environment.
- Execution date.
- Defect reference, where applicable.

No critical requirement should be considered verified without an associated passing test or documented approval of an alternative verification method.

## 20. Confirmed Business Rule Acceptance Tests

The following rules are mandatory:

1. A property configured as `INSTANT` becomes confirmed only after server-side payment verification and inventory validation.
2. A property configured as `OWNER_APPROVAL` remains pending before payment until an authorized owner approves it; no payment order is created while pending.
3. Owner approval revalidates inventory before creating a payment order; confirmation follows only after server-side payment verification and inventory validation.
4. Owner rejection and approval-deadline expiry before payment close the request, release any active hold under the approved inventory policy, and create no refund.
5. An owner cannot approve or reject another owner's booking.
6. Changing a property's confirmation mode does not alter existing booking snapshots.
7. Commission is calculated using the configured rule and its rate, basis, amount, currency, and version are snapshotted.
8. Later commission rule changes do not alter historical bookings.
9. Only approved owners can publish properties.
10. India-first configuration is used for currency, payment, tax, and operational workflows.
11. Payment confirmation cannot rely solely on a browser redirect.
12. Inventory updates for a multi-night booking must succeed together or roll back.
13. Duplicate payment or webhook events cannot cause duplicate financial actions.

## 21. Final Quality Principle

ADIVKA is ready for release only when its critical marketplace workflows are verified through automated and integration testing, booking and payment state remain trustworthy under failures and concurrent operations, and security and operational requirements are satisfied.

Testing must validate not only successful workflows but also unauthorized access, duplicate requests, timeouts, partial failures, recovery, and financial consistency.

## 22. Payment review and refund regression coverage

Automated payment tests must cover admin-only authorization; queue pagination/filter validation; mandatory review/refund reasons; verified provider/order/payment association; review reconciliation with both active and expired inventory holds; full and partial refund requests; idempotency-key replay and request-body conflicts; concurrent amount reservations; captured-balance limits; provider errors/timeouts; refund signature rejection; duplicate and out-of-order refund webhooks; final processed/failed state synchronization; audit events; and guest refund notifications. Razorpay SDK/provider calls in automated tests must be mocked.

Database concurrency tests must assert that successful plus pending refunds never exceed the captured amount. They may run only after inspecting the effective `DATABASE_URL` and confirming that it targets `adivka_test`; development and production databases must not be used. The Vitest configuration disables file-level parallelism when `RUN_DB_INTEGRATION=true` because the guarded integration files share the seeded database. Do not run migration deployment, seed, reset, or integration tests against an unverified target.

## 23. Notification delivery reliability

Notification delivery tests must cover concurrent dispatchers and worker claims, stale processing recovery, active claims, bounded queue/database attempts, final failure fencing, and stale jobs attempting to overwrite newer delivery generations. A persistent notification row remains available in-app when email is skipped, fails, or has an ambiguous provider outcome.

Workers claim notifications atomically with a per-claim token. Completion, skip, retry, and final-failure writes must match that token and the recovery generation. The 15-minute stale threshold must exceed the bounded 60-second Resend request timeout. Stale recoveries are counted and timestamped, and automatic worker recovery is capped at three generations.

Resend retains an email idempotency key for 24 hours. ADIVKA keeps one stable key per notification and stops automatic retries one hour before that provider window expires. The practical guarantee is a durable in-app notification plus up to five provider attempts using that stable key; Resend suppresses duplicate requests within its retention window, but provider acceptance and local database persistence cannot be atomic. If a send may have been accepted but delivery was not recorded, the local notification stays available and the email outcome is recorded as unknown; automatic email delivery stops rather than risking a duplicate after the provider window. Email delivery is not guaranteed exactly once. See [Resend's idempotency-key documentation](https://resend.com/changelog/idempotency-keys).

BullMQ job IDs deduplicate concurrent dispatches only while the corresponding queue job is retained. Failed jobs are retained for a bounded period so a still-pending row can be dispatched again after transient database outages; database claim fencing remains authoritative after queue auto-removal. Graceful shutdown must wait for active worker jobs and final failure-state writes; ungraceful exits are recovered by BullMQ stalled-job handling and the persisted notification lease.
