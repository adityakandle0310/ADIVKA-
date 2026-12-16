# ADIVKA System Test Plan (`test.md`)

## 1. Purpose

The purpose of this test plan is to verify ADIVKA end to end, identify defects before release, validate security, and ensure correct booking, payment, inventory, and financial operations.

Testing must cover normal workflows as well as failure scenarios such as double booking, invalid state transitions, unauthorized owner access, forged or duplicate payment webhooks, expired inventory holds, incorrect commission calculations, and failed refund recovery.

This document defines the testing strategy and release criteria. It does not claim that tests have already been implemented or passed.

## 2. Test Levels

| Test Level | Coverage | Suggested Tools |
|---|---|---|
| Unit | Business logic, state transitions, pricing, validation, commission calculations, permissions | Vitest or Jest |
| API Integration | NestJS REST endpoints, Prisma operations, PostgreSQL transactions, authorization | Supertest + test PostgreSQL |
| Contract | REST request/response consistency and API documentation | OpenAPI validation |
| Frontend Component | Next.js and React components, forms, and user interactions | Vitest + React Testing Library |
| End-to-End | Guest, owner, and admin workflows | Playwright |
| Security | Access control, input validation, rate limits, webhook signatures | Automated and manual tests |
| Concurrency | Inventory holds, simultaneous bookings, and idempotent events | Parallel integration tests |
| Performance | Search, property details, booking, and webhook workloads | k6 or equivalent |
| Reliability and Recovery | Job retries, reconciliation, database restoration, and rollback | Staging exercises |

### Test Execution Strategy

- Run unit tests during development and on every commit.
- Run integration, API contract, build, and security checks on pull requests.
- Run critical end-to-end tests before merging release changes.
- Run performance, recovery, and full regression tests before production releases.
- Execute payment tests using Razorpay sandbox credentials or controlled test doubles.
- Never use real customer payment details or production customer data in automated test fixtures.

## 3. Environments and Test Fixtures

### 3.1 Local Environment

- Docker Compose for isolated PostgreSQL and Redis services.
- Prisma migrations and a dedicated test database.
- Payment sandbox or controlled payment-provider test doubles.
- Test email destinations and mock external services where appropriate.

### 3.2 Staging Environment

- Separate staging database and Redis instance.
- Razorpay sandbox credentials.
- Test guest, owner, and administrator accounts.
- Non-production email destinations.
- Monitoring and error tracking enabled.

### 3.3 Production Environment

- Use controlled smoke tests only.
- Do not execute destructive test scenarios against real customer data.
- Do not use real payment transactions for routine automated tests.
- Verify production configuration and monitoring without exposing sensitive information.

### 3.4 Standard Test Fixtures

Prepare deterministic test data containing:

- Guest account.
- Two independent owner accounts.
- Administrator account.
- At least two properties belonging to different owners.
- Approved, pending, rejected, and unpublished properties.
- Multiple room types and rate plans.
- Limited room inventory across overlapping dates.
- Bookings in each supported booking and payment state.
- Different commission rules and historical commission snapshots.
- Sample coupons, reviews, support tickets, refunds, and payouts.

All test data must be isolated and reproducible.

## 4. Functional Test Checklist

### 4.1 Authentication and Authorization

- [ ] Registration, login, logout, and contact verification work correctly.
- [ ] Invalid credentials return safe and appropriate errors.
- [ ] Session expiration, cookie security flags, and logout invalidation work correctly.
- [ ] Protected endpoints reject unauthenticated users.
- [ ] Guests cannot access owner or administrator routes.
- [ ] Owner A cannot access or modify Owner B's properties, rooms, availability, bookings, or payout information by changing resource IDs.
- [ ] Administrator-only actions reject unauthorized users.
- [ ] Sensitive actions require the configured additional verification or confirmation.
- [ ] Session and role enforcement follow the selected managed authentication provider's documented behavior.

### 4.2 Property and Owner Verification

- [x] All seven approved listing categories are accepted, and unsupported categories are rejected.
- [ ] Owners can create and edit their own draft properties.
- [ ] Invalid property information, room capacity, dates, and pricing are rejected.
- [ ] Unpublished, rejected, or unapproved properties do not appear in public search.
- [ ] Only authorized administrators can approve, reject, or unpublish properties.
- [ ] Property verification decisions record the actor, timestamp, and decision.
- [ ] Private verification documents cannot be accessed publicly.
- [ ] Upload type, file size, and access restrictions are enforced.
- [ ] An owner cannot publish a property before completing the required verification and approval process.

### 4.3 Search, Availability, and Pricing

- [x] Approved property-category search filter accepts only Hotel, Resort, Homestay, Guest House, Hostel, Apartment, or Villa.
- [ ] Search filters, sorting, pagination, and maximum page sizes work correctly.
- [ ] Invalid or past dates, zero guests, and capacity overflow are rejected.
- [ ] Property availability is calculated correctly for the requested date range.
- [ ] Booking APIs recheck authoritative PostgreSQL inventory even if Redis contains stale availability data.
- [ ] Search results do not expose unpublished properties or private owner information.
- [ ] Rate plans and date-specific prices are applied correctly.
- [ ] Server-calculated prices cannot be overridden by client-submitted values.
- [ ] Taxes, discounts, and additional charges follow the configured pricing rules.
- [ ] Price changes between search and checkout are handled safely and transparently.

### 4.4 Booking and Inventory

- [ ] Both instant-confirmation and owner-approval modes follow the property's configured policy.
- [ ] The backend validates dates, guests, room capacity, pricing, and inventory before creating a booking.
- [ ] Inventory holds expire according to the configured duration.
- [ ] Expired or rejected requests release inventory exactly once.
- [ ] Invalid booking state transitions are rejected.
- [ ] The same booking request cannot create unintended duplicate bookings.
- [ ] Guest booking history and current booking status are accurate.
- [ ] Cancellation eligibility is calculated on the server.
- [ ] Booking records preserve the applicable pricing and commission details at booking time.

### 4.5 Instant-Confirmation Booking

- [ ] Backend creates the payment order and associates it with the correct booking.
- [ ] A frontend success redirect alone never confirms a booking.
- [ ] A valid server-side payment verification and inventory validation are required before confirmation.
- [ ] Failed payment leaves the booking unconfirmed.
- [ ] Payment success after inventory hold expiry enters the defined reconciliation or compensation process.
- [ ] A booking cannot be confirmed if inventory is no longer valid.
- [ ] Repeated payment events cannot create multiple confirmations.

### 4.6 Owner-Approval Booking

- [x] An owner-approval request enters `PENDING_OWNER_APPROVAL` without creating a payment record/order or collecting payment, while holding inventory for two hours.
- [x] The correct owner and an administrator can approve; another owner is rejected.
- [x] Owner approval at the exact two-hour deadline is rejected.
- [x] Approval extends inventory for 15 minutes and creates one payment record.
- [x] Owner rejection releases held inventory once; replaying the action does not release twice.
- [x] The two-hour approval expiry and 15-minute payment expiry are idempotent and release inventory once.
- [x] A verified captured owner-approved payment confirms only within the valid payment window; late capture/authorization goes to review.
- [x] Competing owner-approval booking attempts cannot reserve the last unit more than once.
- [x] Owner decisions record the actor and transition in booking history and audit records.
- [ ] Guest and owner interfaces display the correct pending, approved, rejected, or expired status.

**Verified implementation (2026-12-16):** exact two-hour and 15-minute cutoffs are enforced server-side. Owner pending/action/expiry and payment-window UI are implemented; automated browser end-to-end coverage remains outstanding.

### 4.7 Payments, Webhooks, and Refunds

- [ ] Payment orders are created by the backend and linked to the correct booking.
- [ ] Payment verification uses trusted server-side provider data.
- [ ] Valid webhook signatures are accepted.
- [ ] Invalid, missing, or tampered webhook signatures are rejected.
- [ ] Duplicate webhook events are processed idempotently.
- [ ] Out-of-order events cannot cause invalid payment or booking transitions.
- [ ] Payment after inventory hold expiry enters reconciliation or compensation.
- [ ] Payment, booking, and refund states remain separate.
- [ ] Refund amount and eligibility are validated on the server.
- [ ] Repeated refund requests cannot cause duplicate provider refunds.
- [ ] Failed or delayed refunds remain visible for reconciliation.
- [ ] Provider transaction IDs and internal records can be reconciled.
- [ ] Card numbers and CVV values never appear in the application database or logs.
- [ ] Provider failures do not silently mark a booking as paid or refunded.
- [ ] Payment and refund operations preserve an auditable history.

### 4.8 Commission and Financial Calculations

- [ ] Commission is calculated using the configured rule, rate, and calculation basis.
- [ ] Percentage-based and any configured alternative calculation methods produce correct results.
- [ ] Rounding and currency handling are consistent.
- [ ] Commission values are calculated on the server and cannot be changed by the client.
- [ ] Booking records preserve the commission rule/version, rate, basis, amount, and currency used at booking time.
- [ ] Changing a future commission rule does not modify historical booking snapshots.
- [ ] Refund and cancellation calculations follow the approved financial policy.
- [ ] Owner earnings and platform commission reports reconcile with booking and payment records.
- [ ] Payout amounts cannot exceed the eligible payable balance.
- [ ] Unauthorized users cannot view or modify financial reports or payout records.
- [ ] Financial adjustments and administrator overrides are recorded in the audit log.

### 4.9 Wishlist, Coupons, and Rate Plans

- [ ] Guests can add and remove eligible properties from their wishlist.
- [ ] Wishlist entries are private to the authenticated guest.
- [ ] Duplicate wishlist entries are prevented.
- [ ] Coupon codes are validated for eligibility, expiry, usage limits, and applicable properties.
- [ ] Invalid or expired coupons are rejected.
- [ ] Coupon discounts are calculated on the server.
- [ ] Concurrent coupon redemption cannot exceed configured usage limits.
- [ ] Rate plans apply the correct prices and restrictions for the requested dates.
- [ ] Changes to future rate plans do not unexpectedly rewrite existing booking prices.

### 4.10 Notifications, Support, and Reviews

- [ ] Notifications are queued after the relevant database transaction commits.
- [ ] Notification failures retry without duplicating bookings or payments.
- [ ] Exhausted background jobs are visible for operational recovery.
- [ ] Notifications reflect the correct booking, payment, approval, cancellation, and refund status.
- [ ] Guests can create and view their own support tickets.
- [ ] Unauthorized users cannot access another user's support tickets.
- [ ] Support and administrator actions are auditable.
- [ ] Reviews require an eligible completed stay.
- [ ] Duplicate reviews are rejected.
- [ ] Unauthorized review moderation is rejected.

### 4.11 Owner Dashboard and Administrator Operations

- [ ] Owners can view only their own properties, bookings, and operational analytics.
- [ ] Owner dashboard totals match the underlying booking records.
- [ ] Revenue, commission, refund, and payout figures use consistent definitions.
- [ ] Administrators can access permitted marketplace-wide reports.
- [ ] Non-administrators cannot access platform-wide financial reports.
- [ ] Property approval, suspension, refund, and moderation actions are audited.
- [ ] Administrative financial adjustments require appropriate authorization.
- [ ] Report filters and date ranges return accurate results.

## 5. Critical Bug-Finding Scenarios

| ID | Bug Hypothesis / Test | Expected Result |
|---|---|---|
| BUG-01 | Two guests concurrently book the final unit for overlapping dates | At most one succeeds; inventory never becomes negative |
| BUG-02 | Same payment webhook is delivered repeatedly | One valid state transition; no duplicate confirmation |
| BUG-03 | Payment succeeds after the inventory hold expires | No silent confirmation of unavailable inventory; reconciliation or compensation begins |
| BUG-04 | Owner A changes a property ID to Owner B's property ID | Safe 403/404 response; no unauthorized access or mutation |
| BUG-05 | Request body modifies role, owner ID, price, status, or verification flag | Unauthorized fields are rejected or ignored; database remains authoritative |
| BUG-06 | Guest opens success page without completing payment | Booking remains unconfirmed |
| BUG-07 | Email provider fails after payment | Booking state remains correct; notification retries safely |
| BUG-08 | Hold-expiry worker runs twice | Inventory is released once; no duplicate state transition |
| BUG-09 | Redis cache says available after another booking consumes inventory | Backend rechecks PostgreSQL and rejects or recalculates availability |
| BUG-10 | Invalid webhook signature or altered body | Event is rejected; payment state remains unchanged |
| BUG-11 | Cancellation races with payment processing | Valid final state; no duplicate refund or reconfirmation |
| BUG-12 | Database transaction fails halfway through booking creation | No partial booking, inventory, or payment commit |
| BUG-13 | Extremely large page size, request body, or upload | Request is bounded or rejected; service remains responsive |
| BUG-14 | Rate-limit bypass is attempted by changing identity keys | Correct identity-based limits remain enforced |
| BUG-15 | Guessed or shared private verification URL is accessed | Access is denied unless the requester is authorized |
| BUG-16 | Administrator repeats refund or approval action | Idempotent or safely rejected; audit event recorded |
| BUG-17 | Owner rejects a booking request | No payment order or collection; request closes and any active hold is released under the approved policy |
| BUG-18 | Owner approval occurs after the configured deadline | Approval is rejected; timeout workflow remains authoritative |
| BUG-19 | Owner approves after inventory has become unavailable | Booking is not confirmed; configured compensation workflow begins |
| BUG-20 | Commission rule changes after a booking is created | Existing booking commission snapshot remains unchanged |
| BUG-21 | Two users redeem the final permitted coupon simultaneously | Usage limit is not exceeded |
| BUG-22 | Duplicate payout request is submitted | No duplicate payout; financial records remain consistent |
| BUG-23 | Background notification job is retried after partial failure | No duplicate booking or payment operation |
| BUG-24 | Owner requests another owner's financial report | Access is denied; no private financial data is exposed |

## 6. Security Tests

- [ ] Test SQL injection, cross-site scripting, and unexpected object or array inputs.
- [ ] Test mass assignment of role, owner ID, booking status, verification status, price, and payment fields.
- [ ] Verify role-based and resource-level authorization on every protected operation.
- [ ] Verify CSRF protections for cookie-based sessions.
- [ ] Verify strict CORS configuration, security headers, and Content Security Policy.
- [ ] Verify secrets do not appear in source code, client bundles, logs, or error responses.
- [ ] Test request, body, upload, timeout, pagination, and endpoint rate limits.
- [ ] Verify errors do not expose stack traces, SQL statements, secrets, or private customer data.
- [ ] Verify private property verification documents are protected.
- [ ] Verify payment webhook signature validation and replay protection.
- [ ] Run dependency and container/image vulnerability scans.
- [ ] Verify administrator and owner actions produce appropriate audit records.
- [ ] Verify personal and financial information is visible only to authorized users.

## 7. Performance Tests

Define the expected workload before testing. Registered users, monthly active users, peak concurrent users, and booking request rates are different measurements.

Test the following workloads:

- Property search and filtering.
- Property detail and availability lookup.
- Booking creation and inventory holds.
- Payment order creation and verification.
- Webhook processing.
- Owner dashboard and administrative reports.
- Background notification and expiry jobs.

Measure:

- p50 and p95 response latency.
- Error rate and throughput.
- CPU and memory usage.
- PostgreSQL connections, transaction duration, and lock waits.
- Redis latency and job backlog.
- Booking and inventory consistency under load.

Record the workload assumptions, test environment, and actual results. Do not claim capacity or performance targets without measured evidence.

## 8. Reliability and Recovery

- [ ] API or worker restart does not corrupt booking or payment states.
- [ ] Queued jobs resume safely after service restart.
- [ ] Redis outage degrades safely; Redis cache never becomes the source of truth for inventory.
- [ ] Database backup can be restored into a clean environment.
- [ ] Database recovery time and recovery point are documented.
- [ ] Ambiguous payment and refund events can be reconciled.
- [ ] Failed background jobs can be inspected and safely retried.
- [ ] Staging smoke tests and rollback procedures pass.
- [ ] Database migration compatibility is reviewed before deployment.
- [ ] Health and readiness checks work correctly.
- [ ] Monitoring and error alerts detect critical payment, booking, and worker failures.
- [ ] Recovery procedures do not create duplicate bookings, refunds, or payouts.

## 9. Bug Report Template

Every discovered defect should include:

- Bug ID and title.
- Severity: Critical, High, Medium, or Low.
- Environment and commit reference.
- Preconditions and test data.
- Reproduction steps.
- Expected result.
- Actual result.
- Evidence: logs, request/response, screenshot, or trace.
- Root cause.
- Fix and regression test.
- Verification status.

Sensitive information, payment details, credentials, and personal customer data must be redacted from all evidence.

### Severity Guidelines

| Severity | Definition |
|---|---|
| Critical | Payment, security, data-integrity issue, double booking, financial corruption, or cross-owner access |
| High | Core booking, payment, owner approval, or refund workflow is blocked or incorrect |
| Medium | Significant feature degradation with a reasonable workaround |
| Low | Minor UI, layout, or copy issue |

## 10. Release Exit Criteria

A release is ready for production consideration only when:

- [ ] CI unit, integration, API contract, frontend build, and required E2E checks pass.
- [ ] Critical booking, payment, inventory, and authorization scenarios pass.
- [ ] Instant-confirmation and owner-approval flows pass their required tests.
- [ ] Payment verification, webhook signature, idempotency, refund, and reconciliation tests pass.
- [ ] Commission calculation and historical snapshot tests pass.
- [ ] No open Critical or High severity defects remain.
- [ ] No known cross-owner access or privilege escalation exists.
- [ ] Database migration and rollback plans have been reviewed.
- [ ] Backup restoration has been demonstrated.
- [ ] Staging smoke tests, monitoring, and alerts pass.
- [ ] Performance assumptions and measured results are documented.
- [ ] Operational support and payment reconciliation ownership are documented.
- [ ] Production payment, tax, KYC, payout, and refund requirements have been validated with the relevant providers and advisors.

## 11. Assumptions and Open Questions

The following decisions must be finalized before their corresponding production tests can be considered complete:

1. What are the expected peak concurrent users and booking request rates?
2. What cancellation, refund, and exception policies will apply?
3. Is inventory managed as individually bookable units or room-type quantities per date?
4. What are the final commission percentage, calculation basis, rounding, and tax rules?
5. What are the payout eligibility, settlement, and reconciliation rules?
6. Which tests must run on every pull request, and which are required before release?
7. What are the approved performance and recovery targets?

These decisions must be reflected in the relevant requirements, implementation, and test cases before production release.
