# ADIVKA — Booking, Inventory, Payment and Refund Workflow

**Document status:** Draft v0.1

## 1. Core principle
The backend is authoritative for price, availability, booking status, and payment status. A frontend success screen or redirect must never independently confirm a booking.

## 2. Booking sequence
1. Guest searches with destination, dates, occupancy, and room count.
2. Guest selects a property, room type, and rate plan.
3. Backend revalidates all dates, occupancy, price, taxes, discounts, and policy.
4. Backend attempts to allocate a time-limited hold for every night.
5. Backend creates a booking in a pending state and records a price/policy snapshot.
6. Backend creates a Razorpay order using server-side credentials.
7. Guest completes payment through the provider checkout.
8. Backend verifies payment signature and provider state.
9. Backend processes webhook events idempotently.
10. Once inventory and payment requirements are satisfied, backend transitions the booking to confirmed.
11. Guest and owner are notified; confirmation is available in booking history.

## 3. Inventory safety
- Represent sellable inventory at room-type/date level.
- Use unique room-type/date keys.
- Use atomic conditional updates so available quantity cannot become negative.
- For multi-night stays, ensure all nights are allocated or none are; use a supported transaction or a carefully designed reservation/compensation mechanism.
- Give each hold an expiry timestamp.
- A scheduled worker releases expired holds.
- Confirmation and release operations must be idempotent and safe under retries.
- Test two or more guests attempting to book the final unit at the same time.

## 4. Payment states
Suggested states: `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `DISPUTED`, `RECONCILIATION_REQUIRED`.

Map actual provider events and payment capture configuration to these internal states. Do not assume provider events always arrive in order.

## 5. Failure scenarios
| Scenario | Required behavior |
|---|---|
| Order creation fails | Keep booking unconfirmed; release hold when safe |
| Guest closes checkout | Hold expires and inventory is released |
| Payment fails | Mark payment failure; release hold according to policy |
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

## 7. Reconciliation jobs
Periodic jobs should compare local payment/booking records with provider records where supported, find stale pending states, detect unmatched captures/refunds, and create an operations alert or case. Job execution must be repeatable and idempotent.

## 8. Security
Verify webhook signatures against the exact raw body as required by the provider. Keep API secrets in server-side secret storage. Never log full credentials, card data, or sensitive payment payloads.
