# ADIVKA Project

## 1. Project overview

ADIVKA is an India-first accommodation booking marketplace connecting travellers with independent property owners. Its product direction is to reduce the gap between what a property listing promises and what a guest experiences through clear information, property verification, transparent booking terms and dependable booking support.

The first release is a focused, operationally manageable marketplace—not a broad travel super-app. The initial planning target is approximately 500 registered users; this is a validation target, not a guaranteed capacity or evidence of product-market fit.

## 2. Goals

- Enable guests to discover suitable accommodation and complete a booking end to end.
- Enable owners to onboard and manage properties, room types, prices and booking requests.
- Provide clear listing information, policies, pricing and verification status.
- Process payments through a payment provider without storing card data.
- Prevent double booking and maintain consistent booking/payment records.
- Give administrators tools to verify listings, handle reports and audit sensitive actions.
- Validate demand, owner participation, customer trust and marketplace unit economics in a limited pilot.

## 3. Target users

| User | Needs |
|---|---|
| Guest / traveller | Search, compare, understand total price and policies, book, pay, receive confirmation and get support |
| Independent property owner | Create and maintain listing, manage inventory and pricing, respond to requests, track bookings |
| ADIVKA operations/admin | Review owner/property submissions, maintain listing quality, handle disputes and refunds, monitor platform activity |

Initial market and segment focus should be selected through customer interviews and pilot evidence. Potential use cases include stays near hospitals, pilgrimage locations, exam/interview centres or transit hubs; these are hypotheses, not finalized launch segments.

## 4. Core features (MVP / Phase 1)

### Guest
- [ ] Account registration/login and verified contact
- [ ] Browse and search published properties
- [ ] Property details: photos, amenities, location, capacity, policies and available verification details
- [ ] Date/guest availability and transparent price breakdown
- [ ] Booking creation with temporary inventory hold
- [ ] Owner approval or instant-confirmation path according to property policy
- [ ] Payment order and payment confirmation through gateway
- [ ] View booking status and cancellation eligibility
- [ ] Booking confirmation notification

### Owner
- [ ] Owner account/profile
- [ ] Create and edit property listing
- [ ] Upload property images
- [ ] Manage room types, capacity, inventory and prices
- [ ] View and approve/decline booking requests where approval is enabled
- [ ] View upcoming and past bookings

### Admin / operations
- [ ] Review and publish/unpublish property listings
- [ ] Record property verification checks and timestamp
- [ ] View booking/payment status for support
- [ ] Basic user/property moderation and audit trail

### Platform foundation
- [ ] PostgreSQL data model and migrations
- [ ] Role-based and object-level authorization
- [ ] API validation and consistent error responses
- [ ] Payment webhook verification and idempotency
- [ ] Background job for hold expiry and notifications
- [ ] Staging/production deployment, backups and monitoring

## 5. Feature expansion and hardening (Phase 2)

- [ ] Redis-backed rate limiting for sensitive and high-volume endpoints
- [ ] Structured logging, request IDs, error monitoring and health checks
- [ ] Robust validation, request-size limits, timeouts and centralized error handling
- [ ] Payment reconciliation and refund workflow improvements
- [ ] Owner/guest notification preferences and retry handling
- [ ] Reviews for eligible completed bookings, with moderation
- [ ] Improved filters, sorting, pagination and search performance
- [ ] Admin support/dispute workflow and richer audit records
- [ ] Verification recheck/expiry workflow and evidence access controls
- [ ] Security and performance fixes based on measured tests

## 6. Future / extra features (not MVP commitments)

- [ ] Recent, timestamped room walkthrough media or structured room-condition evidence
- [ ] Curated stays for a validated segment or geography
- [ ] Guest support escalation and relocation assistance, only after operational costs and partner capacity are validated
- [ ] Owner analytics and pricing insights
- [ ] Loyalty/referral programme
- [ ] Dedicated search engine if PostgreSQL search becomes insufficient
- [ ] Multi-language and additional regional payment options
- [ ] Mobile app or PWA enhancements
- [ ] Automated trust signals based on verifiable checks—not unsupported guarantees
- [ ] AI-assisted listing content or support tools, with human review and clear boundaries

Future features must not be described as guaranteed services until policy, staffing, evidence and unit economics support them.

## 7. Success criteria

### Product and operation
- Guest can search, select dates, book, pay and receive a confirmed booking in the supported flow.
- Owner can create a listing and manage booking requests/inventory.
- Admin can review and publish a property and inspect a booking/payment record.
- Inventory concurrency tests demonstrate that overlapping requests cannot oversell the configured inventory.
- Payment webhook retries do not duplicate booking/payment effects.
- No critical/high security issues remain open at release.
- Backups can be restored in a documented test.

### Pilot learning metrics

Track, without assuming target values before baseline:
- Search-to-property-view and property-view-to-booking conversion
- Booking completion and payment failure rates
- Owner response time and acceptance rate
- Listing mismatch, check-in denial and support contact rate
- Refund/cancellation rate
- Verification and support cost per completed booking
- Guest repeat intent/retention and owner retention
- Contribution margin per booking after gateway, support, verification and relocation costs

Set numeric thresholds after the pilot's initial baseline and business model are known.

## 8. Non-goals for the first release

- Building a full travel super-app with transport, itinerary and activities.
- Launching nationwide with large inventory before local supply and operations are validated.
- Microservices, Kubernetes, Kafka or complex event-driven infrastructure without measured need.
- Guaranteeing relocation, safety or quality outcomes that ADIVKA cannot operationally deliver.
- Replacing the payment provider or storing card credentials.
- Building a native mobile app before the web booking flow is validated.
- Adding AI features solely for marketing; AI must solve a measured user or operations problem.

## 9. Assumptions and open questions

- [ ] Confirm launch city/region and first customer segment.
- [ ] Confirm whether initial inventory is hotels, homestays, guest houses or a mix.
- [ ] Confirm commission, taxes, cancellation/refund and owner payout rules.
- [ ] Confirm guest payment timing for owner-approved bookings.
- [ ] Confirm operational support hours and escalation/relocation policy.
- [ ] Confirm property verification checklist, evidence retention and re-verification cadence.
- [ ] Confirm pilot size, budget and numeric success thresholds.
- [ ] Confirm whether the approximately 500-user target means registered, monthly active or concurrent users.

## 10. Required booking and operational rules

- Availability in the UI is advisory; the API rechecks inventory at booking time.
- Owner approval and instant confirmation follow each property's configured policy.
- Owner approval holds expire after a configurable deadline.
- Payment orders and verification are server-side; signed webhooks are idempotent; reconciliation is supported.
- Booking, payment and refund statuses remain independent.
- Notification failures are retried through background jobs and must not corrupt booking state.
- Owner/admin operations require role and object-level authorization; verification, refunds and moderation are audited.
- Staging uses sandbox payment credentials; production secrets are isolated.
- Backup restoration, monitoring, health checks and rollback are release requirements.
