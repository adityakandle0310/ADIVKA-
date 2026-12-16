# ADIVKA — Software Requirements Specification (SRS)

**Document status:** Requirements baseline v1.1
**Business decisions confirmed:** 2026-12-01
**Technology alignment:** ADIVKA approved design and technology stack

## Confirmed Business Decisions

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and administrator oversight.
- **Booking confirmation:** Both modes are supported. Each property or applicable rate/booking policy must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized administrator and snapshotted on each booking. No owner subscription revenue is included in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Purpose and Scope

This SRS defines the software requirements for the ADIVKA accommodation marketplace.

It covers:

- Guest-facing web application.
- Owner portal.
- Administrator portal.
- Backend REST API.
- Relational database and data management.
- Booking, inventory, and payment processing.
- Property media storage.
- Notifications and background processing.
- Security, monitoring, testing, and operational services.

The system must support a multi-owner accommodation marketplace with secure property management, reliable booking operations, and India-focused payment and operational workflows.

## 2. Product Perspective

ADIVKA will use a modular monolith architecture initially, with separately organized frontend, backend, database, and background-processing responsibilities.

### 2.1 Approved Technology Stack

| Layer | Technology |
|---|---|
| Programming language | TypeScript |
| Frontend framework | Next.js + React |
| UI styling | Tailwind CSS + shadcn/ui |
| Backend framework | NestJS |
| API architecture | REST API |
| API documentation | OpenAPI/Swagger |
| Shared validation | Zod and NestJS validation pipes |
| Database | PostgreSQL |
| ORM and migrations | Prisma |
| Caching and temporary data | Redis |
| Background processing | BullMQ |
| Authentication | Managed authentication and session library |
| Payment gateway | Razorpay, subject to account approval and compliance |
| Media storage | Cloudinary |
| Maps and location | Google Maps or Mapbox, subject to provider selection |
| Email | Transactional email provider such as Resend |
| Edge and DNS | Cloudflare |
| Monitoring | Sentry and structured application logs |
| Testing | Vitest or Jest, Supertest, Playwright |
| CI/CD | GitHub Actions |
| Local infrastructure | Docker Compose |
| Package management | pnpm |
| Runtime | Node.js 22 LTS or a newer supported LTS |

### 2.2 Architecture Constraints

- The frontend must use Next.js and React.
- The backend must use NestJS and expose documented REST endpoints.
- PostgreSQL is the authoritative persistent data store.
- Prisma must manage database access, schema definitions, and migrations.
- Redis may support caching, temporary data, and background job infrastructure. It must not become the authoritative source of booking inventory or payment records.
- BullMQ must handle suitable asynchronous operations, including notifications, inventory-hold expiry, and reconciliation jobs.
- Shared validation contracts must use Zod where appropriate, with NestJS validation pipes enforcing backend request validation.
- Authentication and session management must use a managed library rather than introducing unnecessary custom authentication primitives.
- OpenAPI/Swagger must document the backend API.
- The initial implementation must remain a modular monolith. Microservices and Kubernetes are not initial requirements.
- Production infrastructure must use managed or appropriately maintained services with separate development, staging, and production environments.

## 3. User Classes

### 3.1 Guest
Searches for accommodation, views properties, manages a wishlist, makes bookings, completes payments, writes eligible reviews, and raises support requests.

### 3.2 Owner
Manages an approved owner account, submits properties for verification, manages rooms and availability, processes reservations according to booking policy, and views permitted business reports.

### 3.3 Administrator
Moderates and operates the marketplace, manages users and owners, reviews property verification, monitors transactions, configures commissions, and accesses authorized platform reports.

### 3.4 Support and Finance Staff
Where enabled, these users receive limited operational permissions according to assigned responsibilities. They must not automatically inherit full administrator privileges.

## 4. Functional Requirements

### 4.1 Identity and Access

- **FR-AUTH-01:** Users must be able to register using supported and validated contact information through the selected authentication provider.
- **FR-AUTH-02:** Authentication credentials and password storage, where applicable, must be handled according to the selected managed authentication provider's documented security practices. ADIVKA must not implement custom password storage or cryptography unnecessarily.
- **FR-AUTH-03:** The system must establish and maintain secure authenticated sessions using the selected provider's supported session mechanism.
- **FR-AUTH-04:** Users must be able to log out, and session invalidation must follow the provider's supported behavior.
- **FR-AUTH-05:** The backend must enforce role-based authorization and resource ownership on every protected API.
- **FR-AUTH-06:** Password recovery, contact verification, and account recovery workflows must be supported where applicable to the selected authentication provider.
- **FR-AUTH-07:** User roles and permissions must be managed securely and must not be changeable through ordinary user-submitted requests.
- **FR-AUTH-08:** Sensitive account and administrative operations must require appropriate authorization and verification.

### 4.2 Guest Discovery

- **FR-SEARCH-01:** Guests must be able to search by destination, check-in date, check-out date, and guest/room counts.
- **FR-SEARCH-02:** Guests must be able to filter by price, approved property category, amenities, and relevant policies. Supported categories are Hotel, Resort, Homestay, Guest House, Hostel, Apartment, and Villa.
- **FR-SEARCH-03:** Guests must be able to sort by relevance, price, rating, and distance where location data supports it.
- **FR-SEARCH-04:** The system must validate date order, occupancy limits, and destination input.
- **FR-SEARCH-05:** The backend must revalidate price and inventory before creating a booking.
- **FR-SEARCH-06:** Public search must return only properties that satisfy the applicable publication and verification requirements.
- **FR-SEARCH-07:** Search results must not expose private owner, guest, verification, or financial information.

### 4.3 Property and Room Information

- **FR-PROP-01:** The system must display property address or area, description, amenities, policies, images, and map location where configured.
- **FR-PROP-02:** The system must display room types, occupancy, bed configuration, included facilities, and restrictions.
- **FR-PROP-03:** The system must display taxes, fees, discounts, and final booking totals distinctly.
- **FR-PROP-04:** The system must display verification and publication status where appropriate.
- **FR-PROP-05:** Property visibility must follow administrator approval and publication policies.
- **FR-PROP-06:** Property media uploads must validate supported file types, size limits, and access permissions.

### 4.4 Owner Portal

- **FR-OWNER-01:** Owners must be able to submit profile and verification information.
- **FR-OWNER-02:** Owners must be able to create and update multiple properties within their authorized ownership.
- **FR-OWNER-03:** Owners must be able to create room types and configure capacity.
- **FR-OWNER-04:** Owners must be able to manage date-based rates and inventory.
- **FR-OWNER-05:** Owners must be able to view and process reservations according to the property's configured booking mode and permitted actions.
- **FR-OWNER-06:** Owners must be able to view booking, occupancy, and revenue summaries for their own properties.
- **FR-OWNER-07:** Owners must be able to manage listing images and property policies.
- **FR-OWNER-08:** Owners must not be able to publish properties before satisfying the required verification and approval process.
- **FR-OWNER-09:** Owners must be able to approve or reject pending owner-approval bookings within the configured deadline.
- **FR-OWNER-10:** Owner approval and rejection decisions must be recorded with appropriate audit information.
- **FR-OWNER-11:** Owners must only access bookings, reports, properties, and financial information they are authorized to access.

### 4.5 Booking and Inventory

- **FR-BOOK-01:** The backend must validate the requested property, room, dates, guest count, pricing, and availability before creating a booking.
- **FR-BOOK-02:** The backend must create a time-limited inventory hold after successful validation.
- **FR-BOOK-03:** Booking prices must be calculated on the server and persisted as a booking price snapshot.
- **FR-BOOK-04:** Inventory allocation must prevent overselling, including during simultaneous booking requests.
- **FR-BOOK-05:** The system must support both instant-confirmation and owner-approval booking modes.
- **FR-BOOK-06:** The backend must enforce the booking mode configured for the property or applicable booking policy.
- **FR-BOOK-07:** The system must maintain explicit booking states and reject invalid state transitions.
- **FR-BOOK-08:** Abandoned or expired holds must release inventory safely and exactly once.
- **FR-BOOK-09:** Guest booking history and booking status must reflect authoritative backend records.
- **FR-BOOK-10:** Cancellation and refund operations must follow the approved cancellation and refund policy.
- **FR-BOOK-11:** Booking state transitions must generate auditable events.
- **FR-BOOK-12:** Repeated requests and concurrent operations must not create duplicate bookings or conflicting inventory allocations.

### 4.6 Payment and Refund Processing

- **FR-PAY-01:** Payment orders must be created by the backend using securely stored provider credentials.
- **FR-PAY-02:** The backend must verify payment information using trusted server-side provider data.
- **FR-PAY-03:** Frontend redirects or client-side success messages must never independently confirm a booking.
- **FR-PAY-04:** Provider webhooks must be authenticated using supported signature verification.
- **FR-PAY-05:** Webhook processing must be idempotent and safe against repeated or out-of-order events.
- **FR-PAY-06:** Payment, booking, and refund records must maintain separate state information.
- **FR-PAY-07:** Failed, delayed, rejected, or ambiguous payment operations must enter appropriate recovery or reconciliation workflows.
- **FR-PAY-08:** Refund requests and provider refund operations must be processed safely without unintended duplication.
- **FR-PAY-09:** Payment and refund records must preserve provider references and relevant audit history.
- **FR-PAY-10:** The payment authorization and capture approach must be validated against Razorpay's supported capabilities and applicable requirements before production.

### 4.7 Booking Confirmation Rules

**Instant-confirmation mode**

- **FR-CONFIRM-01:** An instant-confirmation booking may become `CONFIRMED` only after successful server-side payment verification and inventory validation.
- **FR-CONFIRM-02:** A frontend callback, redirect, or unverified client event must not independently confirm a booking.
- **FR-CONFIRM-03:** If inventory is no longer valid, the booking must not be confirmed and the configured compensation or reconciliation process must be initiated.

**Owner-approval mode**

- **FR-CONFIRM-04:** An owner-approval booking must enter `PENDING_OWNER_APPROVAL` before any payment order is created or payment is collected.
- **FR-CONFIRM-05:** The owner must approve or reject within exactly two hours; the backend holds the required inventory during this period.
- **FR-CONFIRM-06:** Approval requires the active hold, extends it to a 15-minute guest payment deadline, and creates the payment record transactionally.
- **FR-CONFIRM-07:** The booking may become `CONFIRMED` only after server-side verification of captured payment and validation of all held inventory.
- **FR-CONFIRM-08:** Owner rejection or two-hour timeout closes the request and releases the active hold. Payment timeout at 15 minutes expires the booking/payment and releases the hold exactly once. Late provider payment events must be routed to review.
- **FR-CONFIRM-09:** Approval, rejection, and timeout operations must be safe against duplicate or concurrent execution.
- **FR-CONFIRM-10:** After owner approval, a server-side Razorpay order is created when the guest starts checkout. The booking remains unconfirmed until payment verification succeeds.

### 4.8 Commission and Revenue Management

- **FR-COM-01:** Authorized administrators must be able to configure the applicable commission rate and calculation basis.
- **FR-COM-02:** Commission calculations must be performed by the backend.
- **FR-COM-03:** Each booking must preserve the commission rule or version, rate, calculation basis, calculated amount, and currency applicable at booking time.
- **FR-COM-04:** Changes to future commission rules must not rewrite historical booking commission snapshots.
- **FR-COM-05:** Commission calculations must follow the approved rounding and financial calculation rules.
- **FR-COM-06:** Refund, cancellation, and settlement calculations must follow the approved financial policies.
- **FR-COM-07:** Commission configuration changes and financial adjustments must be auditable.
- **FR-COM-08:** Owner financial reports must be restricted to the owner's authorized properties and transactions.

### 4.9 Reviews, Wishlist, and Support

- **FR-ENG-01:** Eligible guests must be able to create reviews according to the defined review policy.
- **FR-ENG-02:** The system must prevent duplicate reviews where the policy permits only one review per eligible stay.
- **FR-ENG-03:** Guests must be able to save and remove properties from a wishlist.
- **FR-ENG-04:** Wishlist information must be private to the relevant guest account.
- **FR-ENG-05:** Guests must be able to create and track support tickets.
- **FR-ENG-06:** Guests must only be able to access their own support tickets.
- **FR-ENG-07:** Administrators must be able to moderate reported reviews and respond to support cases within their assigned permissions.
- **FR-ENG-08:** Relevant review moderation and support actions must be auditable.

### 4.10 Administration

- **FR-ADMIN-01:** Administrators must be able to search and manage users, owners, and properties within their assigned permissions.
- **FR-ADMIN-02:** Administrators must be able to review property submissions and verification evidence.
- **FR-ADMIN-03:** Administrators must be able to monitor bookings, payment status, refunds, and disputes.
- **FR-ADMIN-04:** Authorized administrators must be able to manage commissions, promotions, and platform configuration with audit logs.
- **FR-ADMIN-05:** Administrators must be able to view operational and financial reports according to role restrictions.
- **FR-ADMIN-06:** Administrative actions affecting users, properties, bookings, payments, or financial records must be auditable.
- **FR-ADMIN-07:** Sensitive administrative actions must enforce appropriate authorization and safeguards.

### 4.11 Notifications and Background Processing

- **FR-NOTIFY-01:** The system must generate relevant notifications for booking creation, payment updates, owner decisions, cancellations, and refunds.
- **FR-NOTIFY-02:** Notification delivery must use an appropriate transactional provider.
- **FR-NOTIFY-03:** Suitable asynchronous operations must be processed through background jobs.
- **FR-NOTIFY-04:** Failed background jobs must support controlled retry and operational inspection.
- **FR-NOTIFY-05:** Notification failures must not incorrectly change booking or payment states.
- **FR-NOTIFY-06:** Inventory expiry and reconciliation jobs must be idempotent.

## 5. Non-Functional Requirements

### 5.1 Security
The system must enforce server-side authorization, resource ownership, input validation, secure session management, secure headers, rate limits, safe secret handling, and verified payment webhooks.

### 5.2 Reliability
Booking, inventory, payment, refund, and payout operations must use appropriate transactional consistency, idempotency, and retry/reconciliation procedures.

### 5.3 Performance
Measurable API and page-load targets must be defined after expected traffic and hosting are selected. Performance must be evaluated using documented workloads.

### 5.4 Availability
Production service-level objectives and recovery objectives must be defined before launch.

### 5.5 Accessibility
The system should target WCAG 2.2 AA for core guest and owner workflows.

### 5.6 Maintainability
The application must use modular code, documented interfaces, linting, automated tests, controlled database migrations, and reproducible development environments.

### 5.7 Compatibility
The system must support current stable desktop and mobile browsers.

### 5.8 Privacy
The system must collect only necessary personal information and define appropriate retention, deletion, access, and protection procedures.

### 5.9 Observability
The system must provide structured logs, error monitoring, health checks, and operational visibility for critical application and background-processing workflows.

## 6. Data Requirements

The system must support the following core entities and their appropriate relationships:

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
- Review
- Coupon
- Wishlist
- Notification
- SupportTicket
- Payout
- AuditEvent

The database must use PostgreSQL as the authoritative persistent store, with Prisma managing schema definitions, database access, and migrations.

Data integrity requirements include:

- Appropriate primary keys, foreign keys, unique constraints, and indexes.
- Transactional consistency for critical booking and financial operations.
- Safe concurrent inventory allocation.
- Explicit booking, payment, refund, and payout state management.
- Historical booking price and commission snapshots.
- Audit records for sensitive and financial state transitions.
- Appropriate protection of personal, verification, and financial information.

## 7. External Dependencies and Constraints

The system depends on third-party providers for payment processing, maps and geocoding, transactional email, and image storage.

These dependencies are subject to provider approval, API limits, regional availability, contractual terms, and operational requirements.

Production use requires validation of applicable Indian privacy, consumer, tax, payment, KYC, payout, and marketplace obligations.

Razorpay payment authorization, capture, webhook, refund, and reconciliation capabilities must be validated before the corresponding production workflows are enabled.

## 8. Acceptance Criteria

Requirements are accepted when traceable tests demonstrate expected behavior, including normal and negative paths.

The acceptance process must cover:

- Authentication and authorization boundaries.
- Owner verification and property publication.
- Search, pricing, and availability validation.
- Concurrent booking and inventory allocation.
- Instant-confirmation and owner-approval workflows.
- Server-side payment verification.
- Webhook signature verification and replay handling.
- Refund and reconciliation workflows.
- Commission calculation and historical snapshot immutability.
- Wishlist, coupon, support, and review functionality.
- Owner and administrator reporting permissions.
- Security, performance, and recovery requirements.

Critical workflows must pass their defined tests before production release. Open business, legal, payment-provider, and operational decisions must be resolved before the affected production functionality is enabled.
