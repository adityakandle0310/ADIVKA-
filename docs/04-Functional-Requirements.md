# ADIVKA — Functional Requirements and Use Cases

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Guest use cases
### UC-G01 — Register and sign in
**Actor:** Guest  
**Precondition:** Guest has access to the application.  
**Main flow:** Enter required details → validate input → create account → verify contact when enabled → sign in.  
**Alternates:** Duplicate email/phone, invalid input, weak password, verification expired.  
**Result:** Account is created or a clear actionable error is shown.

### UC-G02 — Search accommodation
**Actor:** Guest  
**Main flow:** Enter destination, dates, guests and rooms → submit → server validates criteria → results are shown with filters and sorting.  
**Alternates:** Invalid dates, no results, unavailable destination.  
**Result:** Search results accurately reflect the requested criteria at search time.

### UC-G03 — View property and choose room
Guest opens a property → reviews photos, location, amenities, policies and price → selects room/rate → proceeds to checkout. Price and availability are revalidated before booking.

### UC-G04 — Book and pay
Guest confirms traveller details → backend recalculates price → backend creates an expiring inventory hold → backend creates provider order → guest completes payment → backend verifies signature/webhook → booking becomes confirmed only after all required checks pass → guest receives confirmation.

### UC-G05 — View or cancel booking
Guest opens booking history → views status and policy → requests cancellation if eligible → server calculates cancellation/refund → booking and refund states are updated and communicated.

### UC-G06 — Review a stay
Guest selects an eligible completed booking → submits rating and text → moderation rules run → review is published or queued for moderation.

## 2. Owner use cases
- UC-O01: Submit owner profile and verification details.
- UC-O02: Create a property with address, coordinates, policies, amenities, and media.
- UC-O03: Create room types, occupancy limits, and rate plans.
- UC-O04: Update availability and prices for date ranges.
- UC-O05: View incoming and confirmed bookings.
- UC-O06: Process permitted booking requests/cancellations.
- UC-O07: View occupancy, revenue, commissions, and payout statements.

Owner access must be scoped to resources the owner is authorized to manage.

## 3. Admin use cases
- UC-A01: Review and approve/reject property submissions.
- UC-A02: Suspend accounts or listings with a recorded reason.
- UC-A03: Search bookings and inspect event history.
- UC-A04: Review payment/refund exceptions and initiate permitted actions.
- UC-A05: Moderate reviews and resolve support tickets.
- UC-A06: Configure commissions/promotions with effective dates and audit records.
- UC-A07: Export reports subject to permissions and privacy controls.

## 4. Booking state model
Suggested states:
- `DRAFT`
- `INVENTORY_HELD`
- `PAYMENT_PENDING`
- `CONFIRMED`
- `PAYMENT_FAILED`
- `HOLD_EXPIRED`
- `CANCEL_REQUESTED`
- `CANCELLED`
- `REFUND_PENDING`
- `PARTIALLY_REFUNDED`
- `REFUNDED`
- `PAYMENT_REVIEW_REQUIRED`

Allowed transitions must be explicitly implemented. Do not permit arbitrary client-supplied state changes. Store timestamps and actor/reason for each transition.

## 5. Core validation rules
- Check-out must be later than check-in.
- Occupancy cannot exceed room-type limits.
- Inventory must be available for every night in the requested stay.
- Price, taxes, discounts, and commission are calculated on the server.
- Currency and rounding rules must be consistent.
- Booking requests must use idempotency keys to avoid duplicate submissions.
- Webhook event IDs and provider payment/order IDs must be deduplicated.
- A cancellation refund must not exceed the captured amount minus prior refunds.

## 6. Definition of done for a feature
A feature is done when UI, API, validation, authorization, persistence, loading/error/empty states, automated tests, and relevant documentation are complete.
