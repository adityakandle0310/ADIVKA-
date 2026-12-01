# ADIVKA System Test Plan (`test.md`)

## 1. Purpose

Test ADIVKA end to end, find defects before release, verify security and booking/payment correctness, and define release readiness. Focus on bugs that happy-path tests miss: double booking, invalid states, unauthorized owner access, forged/duplicate webhooks, stale availability and failed recovery.

## 2. Test levels

| Level | Coverage | Suggested tools |
|---|---|---|
| Unit | State transitions, pricing, validation, permissions | Vitest or Jest |
| API integration | NestJS routes, DB transactions, authorization | Supertest + test PostgreSQL |
| Contract | REST/OpenAPI request and response consistency | OpenAPI validation |
| E2E | Guest, owner and admin workflows | Playwright |
| Security | Access control, input abuse, rate limits, webhook signatures | Automated + manual tests |
| Concurrency | Inventory claims and idempotent events | Parallel integration tests |
| Performance | Search, details, booking, webhook workloads | k6 or equivalent |
| Recovery | Retries, reconciliation, restore and rollback | Staging drills |

Run unit tests on each commit; integration/build/security checks on pull requests; E2E, load and recovery checks before release.

## 3. Environments and fixtures

- Local: Docker Compose with isolated PostgreSQL/Redis and payment sandbox/fakes.
- Staging: separate DB, test accounts, sandbox keys and non-production email destinations.
- Production: real data; controlled smoke checks only.

Use deterministic fixtures: guest, two owners, admin, two properties, limited room inventory and bookings across each state. Never use real customer data in test fixtures.

## 4. Functional test checklist

### Authentication and authorization
- [ ] Register/login/logout and contact verification work; invalid credentials return safe errors.
- [ ] Session cookie flags, expiry and logout invalidation are correct.
- [ ] Anonymous users cannot access protected endpoints; guests cannot call owner/admin routes.
- [ ] Owner A cannot read/change Owner B's property, rooms, availability, bookings or payout data by changing an ID.
- [ ] Admin-only actions reject non-admins; MFA and sensitive-action confirmation are enforced where configured.

### Property and verification
- [ ] Owner can create/edit own draft and room types; invalid capacity, dates, price and fields are rejected.
- [ ] Unpublished/rejected properties are not publicly searchable.
- [ ] Only authorized admins can approve/reject/unpublish; decisions have actor and timestamp audit records.
- [ ] Upload size/type limits work; private verification evidence is not publicly accessible.

### Search and availability
- [ ] Filters, pagination and sorting return correct results; maximum page size is enforced.
- [ ] Invalid/past dates, zero guests and capacity overflow are rejected.
- [ ] Booking API rechecks PostgreSQL inventory even if cache says available.
- [ ] Search does not leak unpublished listings or private owner data.

### Booking
- [ ] Instant-confirm and owner-approval flows follow property policy.
- [ ] Declined/expired requests release inventory exactly once.
- [ ] Invalid state transitions are rejected; price is server-calculated.
- [ ] Guest sees correct status and cancellation eligibility.

### Payments and refunds
- [ ] Order is created by backend and linked to correct booking.
- [ ] Client success redirect alone never confirms payment.
- [ ] Valid webhook signature accepted; invalid/tampered signature rejected.
- [ ] Duplicate/out-of-order webhook events are idempotent and cannot double-confirm/refund.
- [ ] Payment after hold expiry enters reconciliation/compensation flow.
- [ ] Payment, booking and refund states are separate; refund amount/eligibility is server-checked.
- [ ] Reconciliation detects missing, duplicate or mismatched gateway records.
- [ ] Card numbers/CVV never appear in DB or logs.

### Notifications, support and reviews
- [ ] Notification is queued after transaction commit; failure retries without duplicating booking/payment.
- [ ] Exhausted jobs are visible for manual recovery.
- [ ] Reviews require eligible completed stays; duplicate reviews and unauthorized moderation are rejected.
- [ ] Support/admin actions are audited.

## 5. Critical bug-finding scenarios

| ID | Bug hypothesis / test | Expected result |
|---|---|---|
| BUG-01 | Two guests concurrently book the final unit for overlapping dates | At most one succeeds; inventory never goes negative |
| BUG-02 | Same payment webhook delivered repeatedly | One state transition and one confirmation |
| BUG-03 | Payment succeeds after hold expires | No silent confirmation of unavailable inventory; reconciliation path |
| BUG-04 | Owner A changes property ID to Owner B's ID | Safe 403/404; no mutation |
| BUG-05 | Request body modifies role, ownerId, price, status or verified flag | Reject/ignore unauthorized fields; DB remains authoritative |
| BUG-06 | User opens success page without paying | Booking remains unconfirmed |
| BUG-07 | Email provider fails after payment | Booking remains correct; notification retries |
| BUG-08 | Hold-expiry worker runs twice | Inventory released once; no duplicate transition |
| BUG-09 | Cache says available after another booking | API rechecks DB and rejects/recalculates |
| BUG-10 | Invalid webhook signature or altered body | Event rejected; payment unchanged |
| BUG-11 | Cancellation races with payment callback | Valid final state; no double refund/re-confirmation |
| BUG-12 | DB transaction fails halfway | No partial booking/inventory/payment commit |
| BUG-13 | Huge page size/body/upload | Request bounded/rejected; service remains responsive |
| BUG-14 | Rate limit bypass via changing identity key | Correct identity-based limits still apply |
| BUG-15 | Guessed/shared private verification URL | Access denied unless authorized |
| BUG-16 | Repeated admin refund/approval | Idempotent or safely rejected; audit event recorded |

## 6. Security tests

- [ ] Test SQL injection, XSS and unexpected object/array inputs safely.
- [ ] Test mass assignment of role, ownerId, status, verified, price and payment fields.
- [ ] Verify CSRF protections for cookie sessions, strict CORS, security headers and CSP.
- [ ] Verify secrets do not appear in source, client bundles, logs or error responses.
- [ ] Test request/body/upload limits, timeouts, pagination and endpoint rate limits.
- [ ] Errors do not expose stack traces, SQL, secrets or private customer data.
- [ ] Run dependency and container/image vulnerability scans.

## 7. Performance tests

Define workload first: registered users, monthly active users, peak concurrent users and booking rate are different. Test search, property detail, booking hold, payment order and webhook processing. Measure p50/p95 latency, error rate, throughput, CPU/memory, DB connections/lock waits, Redis/job backlog and booking consistency. Record the workload and results; do not claim capacity without evidence.

## 8. Reliability and recovery

- [ ] API/worker restart does not corrupt booking/payment states; queued jobs resume safely.
- [ ] Redis outage degrades safely; cache never becomes inventory authority.
- [ ] Restore a database backup into a clean environment and document recovery time.
- [ ] Ambiguous payment events can be reconciled.
- [ ] Staging smoke tests and rollback procedure pass, including migration compatibility.
- [ ] Health/readiness checks and monitoring alerts work.

## 9. Bug report template

- Bug ID/title and severity (Critical/High/Medium/Low)
- Environment and commit
- Preconditions/test data
- Reproduction steps
- Expected vs actual result
- Evidence (logs/request/response/screenshot/trace; redact secrets and PII)
- Root cause, fix and regression test
- Verification status

Critical: payment/security/data-integrity issue, double booking or cross-owner access. High: core booking flow blocked/incorrect. Medium: significant degradation with workaround. Low: minor UI/copy issue.

## 10. Release exit criteria

- [ ] CI unit, integration, E2E and build checks pass.
- [ ] Critical booking/payment/authorization scenarios pass.
- [ ] No open Critical or High severity defects.
- [ ] Sandbox signature, idempotency, refund and reconciliation tests pass.
- [ ] No known cross-owner access or privilege escalation.
- [ ] Migration and rollback reviewed; backup restore demonstrated.
- [ ] Staging smoke tests, monitoring and alerts pass.
- [ ] Load-test assumptions/results and operational support ownership documented.

## 11. Assumptions and open questions

- Expected peak concurrent users and booking rate?
- Owner approval deadline and hold expiry duration?
- Cancellation/refund policies and exception authority?
- Inventory model: individually bookable unit or room type per date?
- Which tests run on every PR versus pre-release?
