# ADIVKA — Booking, Inventory, Payment and Refund Workflow

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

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

## 7. Reconciliation jobs
Periodic jobs should compare local payment/booking records with provider records where supported, find stale pending states, detect unmatched captures/refunds, and create an operations alert or case. Job execution must be repeatable and idempotent.

## 8. Security
Verify webhook signatures against the exact raw body as required by the provider. Keep API secrets in server-side secret storage. Never log full credentials, card data, or sensitive payment payloads.

## 9. Confirmation-mode state handling

The property confirmation mode is mandatory configuration: `INSTANT` or `OWNER_APPROVAL`.

- **INSTANT:** After the backend verifies payment and confirms the inventory hold is still valid, transition the booking to `CONFIRMED` and notify guest and owner.
- **OWNER_APPROVAL:** After payment verification, transition to `PENDING_OWNER_APPROVAL`; notify the owner and start a configured approval deadline. Do not show the guest a confirmed booking at this stage.
- If the owner approves before the deadline, revalidate inventory and then transition to `CONFIRMED`.
- If the owner rejects, does not respond before expiry, or inventory cannot be retained, transition to the appropriate rejected/expired state and initiate the configured refund/void process. Reconcile provider webhooks and refunds idempotently.
- Define and test the payment authorization/capture strategy with the payment provider before enabling owner approval in production. Never capture or retain funds contrary to provider rules or applicable law.
- Record every transition in an immutable booking event/audit history. The frontend must display the actual backend status.

Suggested statuses (refine before implementation): `PENDING_PAYMENT`, `PENDING_OWNER_APPROVAL`, `CONFIRMED`, `REJECTED`, `EXPIRED`, `CANCELLED`, `REFUND_PENDING`, `REFUNDED`.
