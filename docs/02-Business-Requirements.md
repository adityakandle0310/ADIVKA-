# ADIVKA — Business Requirements Document (BRD)

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Business objectives
- Create a trusted online channel connecting guests with accommodation providers.
- Help owners publish and manage property inventory without relying on manual booking coordination.
- Generate revenue through a clearly disclosed marketplace fee or commission.
- Improve guest confidence through verified listings, accurate availability, transparent pricing, and support.

## 2. Stakeholders
| Stakeholder | Interest / responsibility |
|---|---|
| Guests | Discover, book, pay, modify/cancel where permitted, review, seek support |
| Property owners | List properties, manage inventory and rates, fulfil reservations, receive payouts |
| Administrators | Verify owners/properties, oversee bookings, payments, disputes, content, and reports |
| Customer support | Investigate booking issues and communicate resolutions |
| Finance/operations | Reconcile collections, commissions, refunds, and owner settlements |
| Engineering team | Build, secure, operate, and maintain the platform |

## 3. Business requirements
- BR-01: Guests must be able to search accommodation by destination and stay dates.
- BR-02: Guests must be able to compare properties using meaningful filters and consistent listing information.
- BR-03: The platform must show a price breakdown before payment.
- BR-04: A booking must not be confirmed unless inventory and payment rules have been satisfied.
- BR-05: Owners must be able to manage only properties assigned to their account.
- BR-06: Owners must be able to maintain room types, date-based rates, and sellable inventory.
- BR-07: Administrators must be able to approve, reject, suspend, or request changes to listings.
- BR-08: Booking, payment, refund, cancellation, and payout records must be traceable.
- BR-09: Guests must be able to access their booking history and relevant policies.
- BR-10: The platform must provide support and dispute-management workflows.
- BR-11: Reviews must be tied to eligible completed stays and moderated for abuse.
- BR-12: The platform must provide operational and business reports to authorized users.

## 4. Business rules
1. A property cannot be publicly bookable until required verification and publication checks pass.
2. Only an authenticated and authorized owner can change that owner's properties.
3. Search results are indicative; final availability and price are revalidated during booking.
4. A temporary inventory hold has an expiry time and cannot remain indefinitely.
5. A payment callback in the browser is not sufficient proof of payment.
6. Payment confirmation must be verified server-side using the payment provider's signature/API and webhook process.
7. Booking creation and inventory allocation must be idempotent and concurrency-safe.
8. Cancellation eligibility and refund amount are calculated from the policy snapshot attached to the booking.
9. Only guests with eligible completed bookings may submit a property review.
10. Financial adjustments must be auditable; administrators must not silently edit payment history.

## 5. Revenue and settlement — proposed
- Marketplace commission is calculated from a documented commission basis.
- The booking must store a snapshot of the commission rate and calculation inputs.
- Owner payout is calculated after applicable commissions, refunds, chargebacks, and adjustments.
- The platform must define who is merchant of record, how taxes are handled, and when payouts occur before launch.
- Do not assume that a successful payment automatically means an owner payout is due.

## 6. Risks and mitigations
| Risk | Mitigation |
|---|---|
| Double booking | Date-level inventory, expiring holds, atomic allocation/transactions, concurrency tests |
| Payment succeeded but booking not confirmed | Webhook reconciliation, idempotency, retryable state machine, support queue |
| Fraudulent listings | Owner/property verification, moderation, reporting |
| Misleading prices | Server-calculated price breakdown and booking price snapshot |
| Unauthorized owner access | Backend ownership checks and automated authorization tests |
| Refund disputes | Policy snapshots, event logs, clear guest communication |
| Provider outage | Timeouts, retries where safe, reconciliation jobs, operational alerts |

## 7. Acceptance at business level
The first release is acceptable when a guest can complete a valid booking end-to-end, an owner can manage inventory and fulfil it, and an administrator can oversee listing and booking operations with traceable payment states. Security, payment reconciliation, and no-double-booking tests must pass before launch.
