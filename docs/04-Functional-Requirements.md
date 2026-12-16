# ADIVKA — Functional Requirements and Use Cases

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. Initial operations, currency, taxes, payment methods, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both `INSTANT` and `OWNER_APPROVAL` modes are supported. The applicable property or booking policy determines the mode, and the backend enforces it.
- **Revenue model:** Commission on bookings. Authorized admins configure commission rates and calculation bases. The applicable commission terms are snapshotted on each booking. Owner subscription revenue is not part of the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Guest use cases

### UC-G01 — Register and sign in

**Actor:** Guest

**Precondition:** Guest has access to the application.

**Main flow:** Enter required details → validate input → create account through the approved authentication system → complete applicable contact verification → sign in.

**Alternates:** Duplicate email/phone, invalid input, failed verification, expired verification, or authentication failure.

**Result:** Account is created or a clear actionable error is shown.

### UC-G02 — Search accommodation

**Actor:** Guest

**Main flow:** Enter destination, dates, guests, and rooms → submit search → server validates criteria → display available results with filters and sorting.

**Alternates:** Invalid dates, no results, unavailable destination, or search service failure.

**Result:** Search results reflect the requested criteria at search time. Availability and price must be revalidated before booking.

### UC-G03 — View property and choose room

Guest opens a property → reviews photos, location, amenities, policies, room types, rate plans, and price → selects a suitable room and rate → proceeds to checkout.

Price, occupancy, taxes, discounts, and availability are revalidated by the backend before booking.

### UC-G04 — Book and pay

Guest enters traveller details → backend recalculates the booking price → backend creates a time-limited inventory hold → backend creates the payment order through the configured provider → guest completes payment → backend verifies payment and processes provider events.

The final booking outcome depends on the configured confirmation mode:

- **INSTANT:** The backend creates a time-limited inventory hold and payment order. After successful server-side payment verification and inventory validation, the backend transitions the booking to `CONFIRMED`.
- **OWNER_APPROVAL:** The backend creates a pending request without payment and holds inventory for exactly two hours. The associated owner or an authorized administrator can approve or reject before the deadline. Approval creates the payment record and starts a 15-minute payment window while inventory remains held; the Razorpay order is created when the guest starts payment. The booking is confirmed only after server verification of capture.
- **Rejection or expiry:** Rejection or the two-hour deadline releases inventory. Missing the 15-minute payment deadline expires the booking and payment and releases inventory exactly once. Late or out-of-order provider events cannot confirm an expired booking and are sent to review where necessary.

The guest must see the actual backend booking status. A frontend redirect or payment success screen alone must never confirm a booking.

### UC-G05 — View or cancel booking

Guest opens booking history → views booking details, status, and applicable cancellation policy → requests cancellation if eligible → backend evaluates the stored policy snapshot → booking and refund states are updated independently → guest receives status updates.

### UC-G06 — Review a stay

Guest selects an eligible completed booking → submits a rating and written review → moderation rules are applied → review is published or queued for moderation.

Only eligible bookings may generate reviews.

### UC-G07 — Manage wishlist

Guest adds or removes eligible properties from a personal wishlist → views saved properties → opens a saved property to check current availability and pricing.

Wishlist information must be accessible only to the authorized account.

### UC-G08 — Apply coupons and promotions

Guest enters or selects an available coupon → backend validates its eligibility, effective dates, usage limits, applicable property or booking conditions, and discount rules → eligible discount is included in the server-calculated booking price.

Invalid, expired, exhausted, or ineligible coupons must produce a clear response.

### UC-G09 — Contact support

Guest creates a support request related to a booking, payment, property, or general issue → provides the required details → views support status and responses.

Sensitive payment credentials must not be collected or stored in support messages.

## 2. Owner use cases

- **UC-O01:** Submit owner profile and required verification details.
- **UC-O02:** Create a property with address, coordinates, policies, amenities, and media.
- **UC-O03:** Create and manage room types, occupancy limits, and rate plans.
- **UC-O04:** Update availability, inventory, and prices for date ranges.
- **UC-O05:** View incoming, pending, confirmed, rejected, and cancelled bookings according to authorization.
- **UC-O06:** Approve or reject booking requests when the applicable confirmation mode is `OWNER_APPROVAL`.
- **UC-O07:** Process permitted cancellation requests according to the applicable policy and permissions.
- **UC-O08:** View occupancy, booking revenue, commission deductions, and payout statements.
- **UC-O09:** Manage property information, photos, amenities, and listing status subject to approval and platform rules.

Owner access must be restricted to properties and resources the authenticated owner is authorized to manage.

Unverified or unapproved owners must not publish properties.

## 3. Admin use cases

- **UC-A01:** Review and approve or reject owner verification submissions.
- **UC-A02:** Review and approve or reject property submissions.
- **UC-A03:** Suspend accounts or listings with a recorded reason and audit event.
- **UC-A04:** Search bookings and inspect booking, payment, refund, and audit history.
- **UC-A05:** Review payment and refund exceptions and initiate permitted actions.
- **UC-A06:** Configure commission rates and calculation bases with effective dates and audit records.
- **UC-A07:** Configure permitted promotions and coupon rules.
- **UC-A08:** Moderate reviews and resolve support tickets.
- **UC-A09:** Review owner financial statements and permitted payout information.
- **UC-A10:** Export reports subject to authorization and privacy controls.

Administrative actions must be permission-controlled and auditable.

## 4. Booking, payment, refund, and inventory state handling

These are separate state models. A booking status must not be used as a substitute for payment, refund, or inventory-hold status.

### 4.1 Booking states

Suggested booking states:

- `DRAFT`
- `PENDING_PAYMENT`
- `PENDING_OWNER_APPROVAL`
- `CONFIRMED`
- `REJECTED`
- `EXPIRED`
- `CANCEL_REQUESTED`
- `CANCELLED`

The exact transition rules must be documented and enforced by the backend.

### 4.2 Payment states

Suggested payment states:

- `CREATED`
- `PENDING`
- `AUTHORIZED`
- `CAPTURED`
- `FAILED`
- `DISPUTED`
- `RECONCILIATION_REQUIRED`

Provider-specific events must be mapped to internal payment states. Events may arrive late, repeatedly, or out of order.

### 4.3 Refund states

Suggested refund states:

- `REFUND_PENDING`
- `PARTIALLY_REFUNDED`
- `REFUNDED`
- `REFUND_FAILED`

Refund status must be updated from verified provider responses or events. An accepted refund request does not mean the refund is complete.

### 4.4 Inventory-hold states

Suggested inventory-hold states:

- `ACTIVE`
- `CONSUMED`
- `RELEASED`
- `EXPIRED`

Each hold must have an expiry timestamp. Hold creation, consumption, release, and expiry must be safe under retries and concurrent requests.

### 4.5 State transition requirements

- Only authorized backend operations may change states.
- Do not permit arbitrary client-supplied state changes.
- Store timestamps, actor, reason, and relevant event details for transitions.
- Preserve booking, payment, refund, and inventory history.
- Use idempotency controls for repeated requests and provider events.
- Do not confirm a booking from a frontend callback or redirect alone.

## 5. Core validation and business rules

- Check-out must be later than check-in.
- Dates must be validated using the applicable property-local calendar rules.
- Occupancy cannot exceed room-type limits.
- Inventory must be available for every night in the requested stay.
- Multi-night inventory allocation must succeed for all requested nights or fail safely.
- Price, taxes, discounts, and commission must be calculated on the server.
- Currency and rounding rules must be consistent.
- Booking requests must use idempotency keys to avoid duplicate submissions.
- Provider webhook event IDs and payment/order IDs must be deduplicated.
- A cancellation refund must not exceed the captured amount minus previous refunds.
- Commission terms must be snapshotted at booking time.
- Changes to future commission rules must not rewrite historical booking calculations.
- Only verified and approved owners may publish properties.
- Owner and admin actions must enforce resource-level authorization.
- Payment and refund operations must be reconciled with provider records where supported.

## 6. Security and authorization requirements

- Authentication must use the approved managed authentication/session approach.
- APIs must enforce role-based and resource-level authorization.
- Guests may access only their own account, bookings, wishlist, and support information.
- Owners may manage only their authorized properties and related records.
- Admin privileges must be restricted to authorized administrative roles.
- Sensitive information must not appear in application logs or error responses.
- Payment verification and webhook processing must be server-side.
- Uploaded property media must follow file type, size, and access controls.
- All sensitive administrative and financial operations must generate appropriate audit records.

## 7. Definition of done for a feature

A feature is complete when all applicable items below are satisfied:

1. User interface and user flow are implemented.
2. API endpoints and contracts are implemented and documented.
3. Input validation and business rules are enforced on the backend.
4. Authentication, authorization, and resource ownership checks are implemented.
5. Database persistence and required constraints are implemented.
6. Loading, success, error, and empty states are handled.
7. Automated tests cover normal, failure, boundary, and authorization scenarios.
8. Relevant documentation is updated.
9. Logging, monitoring, and audit requirements are addressed.
10. Critical booking, payment, inventory, and refund behavior is verified through integration and end-to-end tests.

## 8. Technology alignment

Functional requirements must be implemented using the approved stack documented in `design/technology.md`.

The functional requirements do not authorize replacing the approved frontend, backend, database, ORM, queue, payment, authentication, or testing technologies.

Implementation must follow the approved modular-monolith architecture and preserve the booking, inventory, payment, refund, and commission rules defined in the requirements baseline.

## 9. Pending business and operational decisions

The following items require explicit confirmation before the relevant production functionality is enabled:

- Cancellation and refund policy, including deadlines and partial-refund rules.
- Commission percentage, calculation basis, applicable taxes, and settlement rules.
- GST, invoice, owner KYC, marketplace obligations, and other applicable Indian regulatory requirements.
- Razorpay production approval, webhook configuration, and supported payment flows.
- Final notification channels and provider selection.
- Production hosting, backup, and operational support arrangements.

These decisions must be documented and must not be silently assumed by implementation.
