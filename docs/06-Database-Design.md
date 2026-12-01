# ADIVKA — Database Design

**Document status:** Draft v0.1  
**Database:** MongoDB Atlas with Mongoose

## 1. Design principles
- Model data around access patterns and consistency boundaries.
- Use ObjectId references for independently managed entities.
- Store immutable snapshots for booking price, policy, property/room description, and commission at booking time.
- Use unique indexes and idempotency keys where needed.
- Keep payment credentials and sensitive provider secrets out of documents.
- Define retention, deletion, and audit policies before production.

## 2. Core collections
| Collection | Purpose | Important fields (illustrative) |
|---|---|---|
| users | Guest, owner, admin identity | name, email, phone, passwordHash, roles, status |
| ownerProfiles | Owner verification/profile | userId, legalName, verificationStatus |
| properties | Accommodation listing | ownerId, name, address, location, amenities, policies, status |
| roomTypes | Sellable room categories | propertyId, name, capacity, bedType, facilities |
| ratePlans | Pricing rules | roomTypeId, mealPlan, cancellationPolicy, currency |
| inventoryDays | Per-room-type daily availability | roomTypeId, date, total, reserved, held, version |
| bookings | Reservation and price snapshot | guestId, propertyId, roomTypeId, dates, quantity, status, totals |
| bookingEvents | Booking state audit trail | bookingId, fromState, toState, actorId, reason, createdAt |
| payments | Provider payment records | bookingId, provider, orderId, paymentId, amount, currency, status |
| refunds | Refund lifecycle | paymentId, providerRefundId, amount, status |
| reviews | Eligible guest feedback | bookingId, guestId, propertyId, rating, text, status |
| coupons | Discount rules | code, type, value, validity, limits |
| wishlists | Saved properties | userId, propertyIds or separate entries |
| notifications | Delivery records | userId, channel, template, status |
| supportTickets | Guest/owner cases | creatorId, bookingId, category, status |
| payouts | Owner settlement ledger | ownerId, period, gross, commission, adjustments, net, status |
| auditEvents | Sensitive admin/financial actions | actorId, action, resource, before/after summary |

## 3. Inventory model
Use one inventory record per room type per calendar date (one record represents one night). Example fields:
- `roomTypeId`
- `date` stored in a consistent date convention (document timezone semantics)
- `totalUnits`
- `reservedUnits`
- `heldUnits`
- `updatedAt`

Recommended unique index: `{ roomTypeId: 1, date: 1 }`.

Availability for a night is `totalUnits - reservedUnits - heldUnits`, subject to the chosen hold/allocation design. Updates must be conditional and atomic; a multi-night reservation must succeed for all nights or be rolled back. Never treat a single property-level room count as sufficient availability data.

## 4. Booking snapshot
A booking should preserve:
- guest and property references
- property/room display snapshot needed for historical records
- check-in/check-out and timezone convention
- number of rooms and guests
- nightly rate breakdown
- taxes, fees, discounts, currency, grand total
- cancellation policy snapshot
- commission basis/rate snapshot
- booking status and timestamps

## 5. Index recommendations
- `users`: unique normalized email and/or phone where present.
- `properties`: status + location/search fields; geospatial index for coordinates if nearby search is supported.
- `roomTypes`: propertyId.
- `inventoryDays`: unique roomTypeId + date.
- `bookings`: guestId + createdAt; owner/property + dates; unique public booking reference.
- `payments`: unique provider + provider payment ID where present; unique provider order ID as appropriate.
- `bookingEvents`: bookingId + createdAt.
- `reviews`: propertyId + status + createdAt.

Validate all indexes against actual query patterns and MongoDB index constraints before deployment.

## 6. Data integrity and privacy
- Validate references and ownership in service logic.
- Avoid duplicating unnecessary personal data.
- Restrict access to verification documents and redact them from logs.
- Use soft deletion only where business/legal retention permits; define a retention schedule.
- Financial records and audit events should be append-oriented and corrected through compensating entries rather than silent edits.
- Use schema validation and migrations/scripts for controlled changes.

## 7. Open schema decisions
Confirm room allocation semantics (individual rooms vs room-type quantity), timezone rules, multi-room booking behavior, rate-plan complexity, retention rules, and expected reporting queries before finalizing schemas.
