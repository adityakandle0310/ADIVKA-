# ADIVKA — Booking, Inventory, Payment and Refund Workflow

**Document status:** Implemented workflow; business rules confirmed 2026-12-16

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Core principle
The backend is authoritative for price, availability, booking status, and payment status. A frontend success screen or redirect must never independently confirm a booking.

## 2. Booking sequence
1. Guest searches with destination, dates, occupancy, and room count.
2. Guest selects a property, room type, and rate plan.
3. Backend revalidates all dates, occupancy, price, taxes, discounts, and policy.
4. Backend atomically reserves inventory for every night. Instant mode uses the configured instant hold duration; owner-approval mode holds inventory for exactly two hours while awaiting the owner.
5. Backend records the booking request, selected confirmation mode and price/policy snapshot.
6. For `INSTANT`, backend creates a Razorpay order using server-side credentials, guest pays, and the backend verifies payment and inventory before confirming.
7. For `OWNER_APPROVAL`, the owner approves or rejects within two hours. Approval transactionally extends the active hold for 15 minutes, creates a payment record, and notifies the guest. The server creates a Razorpay order when the guest begins payment. The booking is confirmed only after server-side payment verification and inventory validation.
8. Backend processes payment webhook events idempotently.
9. Guest and owner receive notifications reflecting the actual booking and payment states.

The two-hour owner response period and inventory hold, followed by a 15-minute payment window, are approved business rules and are enforced by the backend and expiry worker.

## 3. Inventory safety
- Represent sellable inventory at room-type/date level.
- Use unique room-type/date keys.
- Use atomic conditional updates so available quantity cannot become negative.
- For multi-night stays, ensure all nights are allocated or none are; use a supported transaction or a carefully designed reservation/compensation mechanism.
- Give each hold an expiry timestamp.
- A scheduled worker releases expired holds.
- Owner-approval expiry releases inventory at the two-hour cutoff; payment expiry releases inventory at the 15-minute cutoff.
- Hold status changes and conditional inventory decrements occur in a serializable transaction, so a retry cannot release inventory twice.
- PostgreSQL is authoritative for booking, hold, and inventory state; BullMQ schedules repeated scans and is not the source of truth.
- Confirmation and release operations must be idempotent and safe under retries.
- Test two or more guests attempting to book the final unit at the same time.

## 4. Payment states
Suggested states: `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `DISPUTED`, `RECONCILIATION_REQUIRED`.

The implemented schema also uses `EXPIRED` for payment windows that close without an authorized or captured payment. An authorization or capture arriving after the deadline is routed to review, rather than confirming an expired booking.

Map actual provider events and payment capture configuration to these internal states. Do not assume provider events always arrive in order.

In the current Test Mode implementation, `CREATED` can transition to `FAILED`, `AUTHORIZED`, or `CAPTURED`; `FAILED` can later transition to `AUTHORIZED` or `CAPTURED`; and `AUTHORIZED` can transition to `FAILED` or `CAPTURED`. Captured and refund states cannot be overwritten by delayed authorization or failure events. A failed retry uses the original booking hold and Razorpay order. Captures received after cancellation, hold expiry, amount mismatch, or inventory loss move the payment/booking to review rather than confirming it.

The checkout `payment.failed` callback is a signal to ask the backend to reconcile. It is not trusted as provider proof. The authenticated API fetches the payment by ID and verifies its association with the booking's provider order, amount, and currency before persisting status. Webhook signatures are still verified against NestJS's exact raw request body, and unique Razorpay event IDs are processed transactionally.

## 5. Failure scenarios
| Scenario | Required behavior |
|---|---|
| Order creation fails | Keep booking unconfirmed; release hold when safe |
| Guest closes checkout | Hold expires and inventory is released |
| Payment fails | Persist only a provider-verified failure; leave the booking unconfirmed and keep its hold until cancellation or expiry |
| Payment succeeds but browser closes | Webhook/reconciliation confirms booking |
| Duplicate webhook | Return successful acknowledgement without duplicate side effects |
| Webhook arrives late after hold expiry | Reconcile payment and inventory; do not oversell; trigger refund/manual review if inventory is unavailable |
| Database/API outage | Retry safely using idempotency; reconcile provider state |
| Refund provider failure | Keep refund pending/failed with retry and support workflow |

## 6. Cancellation and refunds
- Read the policy snapshot stored on the booking.
- Calculate eligible refund on the server.
- Record cancellation request, decision, and reason.
- Initiate provider refund using an idempotency/reference mechanism where available.
- Update refund status from verified provider response/webhook.
- Do not mark a refund complete merely because an API request was accepted.
- Preserve original payment and refund records.

### Current admin payment and refund behavior

- Admins can page/filter the `PAYMENT_REVIEW_REQUIRED` queue and inspect the payment, provider references, hold and booking history, refunds, and audit history.
- The review action fetches the provider payment and submits a capture only through the existing trusted payment/inventory transition. It can confirm only while the original active hold, inventory counters, payment amount/currency, and owner payment deadline still pass. It never recreates an expired hold. A verified capture without available inventory remains in payment review for an admin refund decision.
- Admin refund requests require an administrator, a reason, and an idempotency key. Full or partial amounts are reserved transactionally against the verified captured amount. Pending and processed refunds both count toward the cap, including during concurrent requests.
- Refund acceptance moves the local refund to `SUBMITTED`. A separate provider fetch or `refund.processed` event is required for `PROCESSED`. A provider timeout or unmatched event leaves the amount reserved and available for same-key retry or manual reconciliation; a verified `refund.failed` event releases that reservation.
- A partial refund leaves the Payment `PARTIALLY_REFUNDED` once no refund remains pending. A full refund sets Payment to `REFUNDED`. While any refund is pending, Payment remains `REFUND_PENDING`. Booking status is kept separate and is not changed by a refund. The guest receives an idempotent notification for submission and final provider outcome.
- Refunds are admin-initiated only. Booking cancellation does not automatically issue a refund; cancellation eligibility and any automatic refund policy remain subject to approved business rules.

## 7. Reconciliation jobs
Periodic jobs should compare local payment/booking records with provider records where supported, find stale pending states, detect unmatched captures/refunds, and create an operations alert or case. Job execution must be repeatable and idempotent.

## 8. Security
Verify webhook signatures against the exact raw body as required by the provider. Keep API secrets in server-side secret storage. Never log full credentials, card data, or sensitive payment payloads.

## 9. Confirmation-mode state handling

The property confirmation mode is mandatory configuration: `INSTANT` or `OWNER_APPROVAL`.

- **INSTANT:** After the backend verifies payment and confirms the inventory hold is still valid, transition the booking to `CONFIRMED` and notify guest and owner.
- **OWNER_APPROVAL:** Create `PENDING_OWNER_APPROVAL` without creating a payment or Razorpay order. Hold required inventory and notify the owner and guest with the exact two-hour deadline. Do not show the guest a confirmed booking.
- If the owner approves before the deadline, require the active hold and transactionally set the 15-minute payment deadline, create the payment record and notify the guest. The guest action then creates a server-side Razorpay order.
- If the owner rejects or the two-hour deadline expires, set `REJECTED` or `EXPIRED` and release the active hold. No payment has been collected.
- If payment is not completed by the 15-minute deadline, set the booking and payment to `EXPIRED` and release the hold. Authorized/captured exceptions go to `PAYMENT_REVIEW_REQUIRED` for reconciliation.
- Confirm only after the backend verifies a captured payment, the booking is still `PAYMENT_PENDING`, and all inventory hold counters remain valid. Duplicate/out-of-order provider events are idempotent and cannot confirm after expiry.
- Record every transition in booking history and the audit log. Notifications use idempotency keys and are dispatched through the existing worker.
- Record every transition in an immutable booking event/audit history. The frontend must display the actual backend status.

The current booking states include `PENDING_OWNER_APPROVAL`, `PAYMENT_PENDING`, `CONFIRMED`, `REJECTED`, `EXPIRED`, `CANCELLED`, and `PAYMENT_REVIEW_REQUIRED`; payment states are tracked independently. Owner approval precedes payment order creation and payment collection.
