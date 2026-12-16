# ADIVKA Project

## 1. Project Overview

ADIVKA is an India-first, multi-owner accommodation booking marketplace connecting travellers with independent property owners.

The platform enables guests to discover, compare, and book accommodation while providing property owners with tools to manage properties, rooms, pricing, inventory, and reservations.

ADIVKA focuses on transparent pricing, verified property listings, reliable booking workflows, secure payments, and effective customer support.

This document defines the product scope and delivery priorities. The authoritative technology decisions are maintained in `design/technology.md`. The 13 documents in `docs/` remain the source of truth for approved business and functional requirements.

## 2. Project Objectives

- Build a reliable accommodation booking marketplace.
- Support multiple independent property owners.
- Provide guests with property discovery, availability, pricing, and booking features.
- Support instant booking and owner-approval booking modes.
- Integrate secure online payments through Razorpay.
- Provide property owners with property and reservation management.
- Provide administrators with verification, moderation, commission, and reporting capabilities.
- Maintain booking, payment, refund, and inventory consistency.
- Build a scalable foundation without unnecessary microservices or infrastructure complexity.

## 3. Target Users

| User | Responsibilities |
|---|---|
| Guest | Search properties, manage wishlist, book accommodation, make payments, and request support |
| Property Owner | Register, manage properties, configure rooms and pricing, maintain inventory, and respond to bookings |
| Administrator | Verify owners and properties, manage listings, oversee commissions, and handle operational issues |
| Support Staff | Handle customer queries, booking issues, and permitted support operations |

## 4. Technology Direction

All implementation must follow `design/technology.md`.

The approved technology stack is:

| Layer | Technology |
|---|---|
| Language | TypeScript |
| Frontend | Next.js + React |
| UI | Tailwind CSS + shadcn/ui |
| Backend | NestJS REST API |
| API Documentation | OpenAPI / Swagger |
| Validation | Zod + NestJS Validation Pipes |
| Database | PostgreSQL |
| ORM | Prisma |
| Cache | Redis |
| Background Jobs | BullMQ |
| Image Storage | Cloudinary |
| Payments | Razorpay |
| Authentication | Managed authentication or maintained session library |
| Email | Transactional email provider such as Resend |
| Monitoring | Sentry + structured logging |
| Testing | Jest or Vitest, Supertest, Playwright |
| CI/CD | GitHub Actions |
| Local Development | Docker Compose |

The architecture will initially follow a modular monolith approach. Microservices and Kubernetes are not part of the initial implementation.

## 5. Project Scope

### Phase 1 — Core Marketplace MVP

#### 5.1 Guest Features

- [ ] Guest registration and login.
- [ ] Secure session management and account recovery.
- [ ] Browse published properties.
- [ ] Search properties by destination and stay dates.
- [ ] Filter and sort available properties.
- [ ] View detailed property information.
- [ ] View room types, occupancy, amenities, and policies.
- [ ] Check availability and pricing.
- [ ] Create accommodation bookings.
- [ ] Complete payments through Razorpay.
- [ ] View booking history and booking status.
- [ ] Receive booking and payment notifications.
- [ ] Add and remove properties from wishlist.
- [ ] Access customer support.

#### 5.2 Property Owner Features

- [ ] Owner registration and profile management.
- [ ] Submit an owner application for administrative verification (Phase 1); document-based KYC is a Phase 2 dependency after requirements are validated.
- [ ] Create and manage multiple properties.
- [ ] Upload property images through Cloudinary.
- [ ] Manage property descriptions and amenities.
- [ ] Create and manage room types.
- [ ] Configure occupancy and room capacity.
- [ ] Manage room pricing and inventory.
- [ ] View booking requests.
- [ ] Approve or reject owner-approval bookings.
- [ ] View reservation history.
- [ ] View basic booking and revenue summaries.

#### 5.3 Administrator Features

- [ ] Admin authentication and role-based access.
- [ ] Review owner verification submissions.
- [ ] Verify and approve properties.
- [ ] Publish or unpublish property listings.
- [ ] Manage guest and owner accounts.
- [ ] Monitor bookings and payments.
- [ ] Handle permitted refund and support operations.
- [ ] Configure commission rules.
- [ ] Manage promotions and applicable discounts.
- [ ] Moderate reviews and reported content.
- [ ] View operational and financial reports.
- [ ] Access audit history.

#### 5.4 Platform Foundation

- [ ] Implement Next.js frontend.
- [ ] Implement NestJS REST API.
- [ ] Configure PostgreSQL and Prisma.
- [ ] Configure Redis and BullMQ.
- [ ] Implement shared validation and API contracts.
- [ ] Integrate Razorpay payment processing.
- [ ] Integrate Cloudinary image management.
- [ ] Implement managed authentication/session handling.
- [ ] Implement structured error handling and logging.
- [ ] Configure environment variables and secrets.
- [ ] Configure Docker Compose for local development.
- [ ] Configure GitHub Actions CI/CD.
- [ ] Implement automated tests for critical workflows.

### Phase 2 — Operational Improvements

- [ ] Improve search and filtering performance.
- [ ] Expand booking and payment reconciliation.
- [ ] Improve refund and cancellation workflows.
- [ ] Implement advanced notification handling and retries.
- [ ] Expand customer support and dispute management.
- [ ] Implement reviews and moderation workflows.
- [ ] Improve owner analytics and revenue reports.
- [ ] Expand admin financial reporting.
- [ ] Implement payout and settlement workflows after provider and legal validation.
- [ ] Implement payout provider reconciliation and discrepancy review workflows after provider and compliance validation.
- [ ] Add verification expiry and re-verification workflows.
- [ ] Improve monitoring, logging, and alerting.
- [ ] Conduct performance and security hardening.

### Phase 3 — Future Enhancements

These are potential future features, not initial release commitments.

- [ ] Curated accommodation collections.
- [ ] Loyalty and referral programmes.
- [ ] Additional regional languages.
- [ ] Native mobile application.
- [ ] Advanced owner analytics.
- [ ] Dedicated search infrastructure if required by measured scale.
- [ ] AI-assisted customer support.
- [ ] AI-assisted property listing improvements.
- [ ] Enhanced property walkthrough media.
- [ ] Additional travel-related services.

## 6. Critical Booking and Payment Rules

These are mandatory business rules.

1. The backend must validate availability and pricing before creating a booking.
2. Inventory holds must expire automatically when payment or the required next action is not completed within the configured period.
3. Payment orders must be created server-side.
4. A browser redirect or frontend callback must never independently confirm a booking.
5. Payment must be verified through the payment provider's server-side verification and webhook mechanisms.
6. In instant-booking mode, the booking becomes `CONFIRMED` only after verified payment and successful inventory validation.
7. In owner-approval mode, inventory is held while the booking remains `PENDING_OWNER_APPROVAL` for up to two hours; only the property owner or an administrator can decide.
8. Approval extends the hold for a 15-minute payment window. Payment is collected only after approval, and the booking is confirmed after server-side capture verification and inventory validation.
9. Rejection, timeout, or inventory loss must trigger the configured refund or payment-void process.
10. Booking, payment, and refund must maintain separate state machines.
11. Payment processing and webhook handling must be idempotent.
12. Commission terms must be snapshotted at booking time so historical records are not changed by future commission updates.
13. Owner and administrator actions must be authorized and auditable.
14. Payment authorization/capture behavior for owner-approved bookings must be validated with Razorpay and applicable legal requirements before production.

Owner-approval timing is fixed at two hours for the owner decision and 15 minutes for guest payment after approval. Approved property categories are Hotel, Resort, Homestay, Guest House, Hostel, Apartment, and Villa.

## 7. Architecture and Module Organization

The application will use a modular monolith architecture.

Planned application structure:

- `apps/web` — Next.js guest, owner, and admin interfaces.
- `apps/api` — NestJS REST API and business modules.
- `apps/worker` — Background job processing using BullMQ.
- `packages/shared-types` — Shared TypeScript types.
- `packages/validation` — Shared validation schemas.
- `packages/config` — Shared configuration.
- `prisma/` — Database schema and migrations.
- `infrastructure/` — Deployment and infrastructure configuration.
- `docs/` — Business and functional documentation.
- `design/` — Technical design documentation.

Major business modules:

- Authentication and Users
- Guest Management
- Owner Management
- Property Management
- Room and Inventory Management
- Search and Discovery
- Booking Management
- Payment and Refund Management
- Commission Management
- Wishlist
- Reviews
- Notifications
- Support
- Payouts
- Administration
- Audit and Reporting

Modules should have clear responsibilities and communicate through defined application services and interfaces.

## 8. Requirements Coverage

The approved Software Requirements Specification remains authoritative.

| Requirement | Planned phase |
|---|---|
| Authentication and authorization | Phase 1 |
| Guest search and property discovery | Phase 1 |
| Property and room management | Phase 1 |
| Availability and inventory | Phase 1 |
| Instant and owner-approval bookings | Phase 1 |
| Razorpay payment integration | Phase 1 |
| Booking history and notifications | Phase 1 |
| Wishlist | Phase 1 target |
| Support tickets | Phase 1 essential capability; expansion in Phase 2 |
| Commission configuration and snapshots | Phase 1 |
| Promotions and coupons | Phase 1 foundation; expansion in Phase 2 |
| Owner revenue summaries | Phase 1 basic; Phase 2 advanced |
| Reviews and moderation | Phase 2 |
| Payouts and settlements | Phase 2, subject to validation |
| Advanced financial reports | Phase 2 |
| Security and audit controls | Phase 1 foundation and continuous improvement |

A requirement must not be silently removed because its implementation is scheduled for a later phase. Any scope deferral must be explicitly approved and tracked.

## 9. Security and Reliability Objectives

- Use managed authentication or a maintained session library.
- Enforce role-based and resource-level authorization.
- Validate all API inputs.
- Protect payment endpoints and verify provider webhooks.
- Use idempotency for financial operations.
- Protect secrets and sensitive environment configuration.
- Restrict file types and upload sizes.
- Apply secure headers, appropriate CORS and CSRF protections.
- Maintain audit events for important business operations.
- Use database backups and test restoration.
- Implement monitoring and structured logs.
- Ensure background-job failures can be retried and investigated.
- Prevent concurrent booking requests from overselling inventory.

## 10. Success Criteria

The initial pilot should demonstrate that:

- Guests can discover and book properties successfully.
- Owners can manage their listings and reservations.
- Administrators can verify and manage properties.
- Both booking-confirmation modes work correctly.
- Payments are verified server-side.
- Inventory remains consistent during concurrent booking attempts.
- Duplicate webhooks do not create duplicate financial operations.
- Commission values remain historically accurate.
- Support and refund issues can be investigated.
- Critical security and reliability checks pass.

Metrics to monitor include booking conversion, payment failure rate, owner response time, cancellation/refund rate, support resolution time, guest retention, and contribution margin per booking.

Numeric targets should be established after collecting pilot baseline data.

## 11. Open Business and Operational Decisions

The following decisions must be finalized before relevant production functionality is enabled:

- Commission percentage and calculation basis.
- Cancellation and refund policy.
- Owner payout and settlement process.
- Payment authorization/capture strategy.
- GST, invoicing, KYC, and marketplace compliance.
- Payment provider production approval.
- Maps and geocoding provider.
- Email and SMS notification providers.
- Property verification requirements.
- Support operating hours and escalation process.

## 12. Non-Goals for the Initial Release

- Building a complete travel super-app.
- Launching every Indian city simultaneously.
- Introducing microservices without a demonstrated need.
- Introducing Kubernetes for the initial modular monolith.
- Building a native mobile app before validating the web product.
- Offering relocation or emergency assistance without operational capability.
- Introducing AI features without a defined business purpose.

## 13. Release Readiness

Before production launch:

- Complete critical guest, owner, and admin workflows.
- Verify payment integration and webhook signatures.
- Test both booking-confirmation modes.
- Test payment failures, owner rejection, timeouts, refunds, and inventory conflicts.
- Validate India-specific legal, tax, privacy, KYC, and marketplace requirements.
- Verify authorization and audit controls.
- Test backups and restoration.
- Configure monitoring and incident response.
- Document operational procedures.
- Review and approve any deferred requirements.

## 14. Final Project Direction

ADIVKA will be developed using the technology stack documented in `design/technology.md`.

The product will prioritize booking correctness, payment reliability, inventory integrity, owner trust, transparent pricing, and operational control.

The initial release will establish a reliable marketplace foundation. Subsequent phases will expand functionality based on customer feedback, operational evidence, business performance, and approved requirements.
