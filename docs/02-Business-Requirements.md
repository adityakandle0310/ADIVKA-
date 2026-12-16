# ADIVKA — Business Requirements Document (BRD)

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both `INSTANT` and `OWNER_APPROVAL` modes are supported. Each property or applicable booking policy must specify the confirmation mode, which the backend must enforce.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is included in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Business objectives

- Create a trusted online channel connecting guests with accommodation providers.
- Help independent owners publish and manage property inventory without relying on manual booking coordination.
- Generate revenue through a clearly disclosed marketplace commission.
- Improve guest confidence through verified listings, accurate availability, transparent pricing, and support.
- Provide owners with practical tools for reservation management and business performance.
- Establish reliable financial records for payment collection, commission calculation, refunds, and owner settlements.

## 2. Stakeholders

| Stakeholder | Interest / responsibility |
|---|---|
| Guests | Discover, book, pay, modify/cancel where permitted, review, and seek support |
| Property owners | List properties, manage inventory and rates, fulfil reservations, and receive eligible payouts |
| Administrators | Verify owners/properties, oversee bookings, payments, disputes, content, and reports |
| Customer support | Investigate booking issues and communicate resolutions |
| Finance/operations | Reconcile collections, commissions, refunds, chargebacks, and owner settlements |
| Engineering team | Build, secure, operate, and maintain the platform |

## 3. Business requirements

- **BR-01:** Guests must be able to search accommodation by destination and stay dates.
- **BR-02:** Guests must be able to compare properties using meaningful filters and consistent listing information.
- **BR-03:** The platform must show a transparent price breakdown before payment, including applicable taxes, fees, and discounts.
- **BR-04:** A booking must not be confirmed unless the applicable inventory, payment, and booking-confirmation rules have been satisfied.
- **BR-05:** Owners must be able to manage only properties assigned to their account.
- **BR-06:** Owners must be able to maintain room types, date-based rates, rate plans, and sellable inventory.
- **BR-07:** Administrators must be able to approve, reject, suspend, or request changes to owner accounts and property listings.
- **BR-08:** Booking, payment, refund, cancellation, commission, and payout records must be traceable.
- **BR-09:** Guests must be able to access their booking history and relevant policies.
- **BR-10:** The platform must provide support and dispute-management workflows.
- **BR-11:** Reviews must be tied to eligible completed stays and moderated for abuse.
- **BR-12:** The platform must provide operational and business reports to authorized users.
- **BR-13:** The platform must support both instant booking confirmation and owner-approval booking workflows.
- **BR-14:** The platform must calculate commission using the applicable configured rules and preserve the calculation snapshot for each booking.
- **BR-15:** Guests must be able to maintain a wishlist of saved properties.
- **BR-16:** The platform must support configurable coupons and promotional discounts subject to eligibility and usage rules.
- **BR-17:** The platform must provide booking, payment, cancellation, refund, and owner-approval notifications through configured channels.
- **BR-18:** Owner registration and property publication must follow verification and administrative approval requirements.

## 4. Business rules

1. A property cannot be publicly bookable until required owner verification, property approval, and publication checks pass.
2. Only an authenticated and authorized owner can change that owner's properties.
3. Search results are indicative; final availability and price are revalidated during booking.
4. A temporary inventory hold has an expiry time and cannot remain indefinitely.
5. A payment callback in the browser is not sufficient proof of payment.
6. Payment confirmation must be verified server-side using the payment provider's supported signature/API and webhook process.
7. Booking creation and inventory allocation must be idempotent and concurrency-safe.
8. Cancellation eligibility and refund amount are calculated from the policy snapshot attached to the booking.
9. Only guests with eligible completed bookings may submit a property review.
10. Financial adjustments must be auditable; administrators must not silently edit payment history.
11. `INSTANT` bookings may be confirmed only after successful server-side payment verification and inventory validation.
12. `OWNER_APPROVAL` bookings must remain `PENDING_OWNER_APPROVAL` for at most two hours while the requested inventory is held. No payment is collected before approval.
13. The associated owner or an authorized administrator may approve or reject before the deadline. Approval requires an active hold, extends it for exactly 15 minutes, and creates the payment record.
14. Owner rejection or two-hour timeout releases the hold. Failure to complete payment within 15 minutes expires the booking/payment and releases the hold exactly once.
15. After owner approval, the guest must complete payment; the booking is confirmed only after server-side Razorpay verification of capture and inventory validation. Late or inconsistent provider events go to review, not confirmation.
16. Booking, payment, refund, and inventory-hold statuses must be tracked separately.
17. Duplicate, delayed, or out-of-order payment-provider events must not create duplicate bookings, captures, refunds, or financial records.
18. Commission rate, calculation basis, and relevant calculation inputs must be snapshotted at booking time. Future commission changes must not rewrite historical bookings.
19. Wishlist access must be restricted to the authorized guest.
20. Coupons must be validated on the backend for validity, eligibility, usage limits, and applicable booking conditions.
21. Owner and administrator actions involving financial or booking outcomes must be authorized and auditable.
22. Property listings use only these approved categories: Hotel, Resort, Homestay, Guest House, Hostel, Apartment, and Villa.

## 5. Revenue and settlement

- Marketplace commission is calculated from a documented commission basis.
- Authorized administrators can configure commission rates and calculation rules.
- The booking must store a snapshot of the applicable commission rate, basis, and calculation inputs.
- Owner payout calculations must account for applicable commissions, refunds, chargebacks, and authorized adjustments.
- The platform must define who is merchant of record, how taxes are handled, and when payouts occur before launch.
- A successful payment does not automatically mean an owner payout is due.
- Financial reporting must distinguish gross booking value, collected payments, commission, refunds, adjustments, and payable owner amounts.
- Commission configuration changes must be effective-dated and auditable.
- Historical booking calculations must remain reproducible from their stored snapshots.

### 5.1 Financial and operational records

The system must maintain distinct records for:

- Booking and booking-event history.
- Payment attempts, provider orders, and payment transactions.
- Refund requests and provider refund transactions.
- Inventory holds and inventory allocation.
- Commission calculations and commission snapshots.
- Owner payout and settlement records.
- Financial adjustments and reconciliation exceptions.

These records must be linked appropriately without treating one status as a substitute for another.

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Double booking | Date-level inventory, expiring holds, atomic allocation/transactions, and concurrency tests |
| Payment succeeded but booking not confirmed | Webhook reconciliation, idempotency, retryable state transitions, and support queue |
| Fraudulent listings | Owner/property verification, moderation, and reporting |
| Misleading prices | Server-calculated price breakdown and booking price snapshot |
| Unauthorized owner access | Backend ownership checks and automated authorization tests |
| Refund disputes | Policy snapshots, event logs, and clear guest communication |
| Provider outage | Timeouts, safe retries, reconciliation jobs, and operational alerts |
| Owner fails to respond to booking request | Configured approval deadline, automatic expiry, and appropriate payment resolution |
| Commission calculation disputes | Effective-dated commission rules, immutable booking snapshots, and financial audit records |
| Incorrect financial settlement | Reconciliation controls, authorized adjustments, and settlement reports |
| Coupon misuse | Server-side eligibility validation, usage limits, and idempotent redemption |

## 7. Business-level acceptance criteria

The first release is acceptable when:

1. A guest can search, compare, and select an eligible property and room.
2. The system presents a transparent server-calculated booking price before payment.
3. A guest can complete a valid `INSTANT` booking end-to-end.
4. A guest can submit an `OWNER_APPROVAL` request without being charged and see its pending status.
5. An authorized owner can approve or reject an eligible pending booking.
6. Owner approval triggers inventory revalidation before payment is collected.
7. After approval, payment verification completes the booking; rejected or expired requests release held inventory without a refund.
8. An owner can manage authorized properties, rooms, rates, inventory, and reservations.
9. An administrator can oversee owner verification, property listings, bookings, financial exceptions, and support operations.
10. Payment, refund, commission, and payout records are independently traceable.
11. Duplicate payment events and concurrent booking attempts cannot cause duplicate financial actions or overselling.
12. Wishlist, coupon, and notification functionality works according to the approved release scope.
13. Automated security, authorization, payment reconciliation, and no-double-booking tests pass before production launch.
14. Applicable India-specific tax, KYC, payment-provider, and marketplace obligations have been reviewed before production launch.

## 8. India-first compliance and operational dependencies

The following matters require qualified business, legal, tax, and provider validation before production:

- Applicable GST and invoicing requirements.
- Owner KYC and verification requirements.
- Marketplace obligations and merchant-of-record responsibilities.
- Payment collection, authorization, capture, refund, and settlement arrangements.
- Razorpay production approval and webhook configuration.

Phase 1 owner verification is the administrative owner-application workflow. Document-based KYC collection and provider verification belong to Phase 2 after requirements are validated; applicable KYC obligations remain a production launch gate.
- Cancellation, refund, and chargeback policies.
- Data protection, retention, and privacy obligations.
- Owner payout timing and financial reconciliation procedures.

Requirements must be implemented only after the applicable business and compliance decisions are documented.

## 9. Scope control

The initial release is limited to the India-first multi-owner accommodation marketplace and the approved features documented in the requirements baseline.

International expansion, owner subscription revenue, loyalty programmes, AI-driven dynamic pricing, and native mobile applications are outside the initial release unless explicitly approved through a documented scope change.

The approved technology stack and architecture remain governed by `design/technology.md`. This BRD defines business requirements and does not authorize changes to the approved technology stack.
