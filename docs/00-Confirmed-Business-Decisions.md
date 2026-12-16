# ADIVKA — Confirmed Business Decisions

**Version:** 1.1
**Confirmed:** 2026-12-16
**Status:** Approved business rules for product and technical planning

| Decision | Confirmed choice | Product consequence |
|---|---|---|
| Launch market | India first | Initial launch scope and operations are India-focused; international expansion is out of scope for MVP. |
| Marketplace model | Multi-owner | Independent owners can onboard and manage properties, subject to verification and admin controls. |
| Booking confirmation | Both | Every property uses either instant confirmation or owner approval; backend enforces the configured mode. |
| Revenue model | Commission | Commission rules are configurable and the applied rate/basis/amount are snapshotted per booking. Owner subscriptions are not part of the initial model. |
| Brand | ADIVKA | Use ADIVKA consistently in product documentation, UI, repository and communications. |

## Binding rules

1. A booking is never marked confirmed based solely on a browser redirect or frontend callback.
2. Instant mode confirms only after server-side payment verification and inventory validation.
3. An owner has exactly two hours to approve or reject an owner-approval request. Required inventory is held while the request is pending.
4. Rejection or the two-hour timeout releases the inventory. Approval starts a 15-minute guest payment window; payment timeout expires the payment and releases inventory.
5. Confirm only after successful server-side Razorpay payment verification. A late capture or authorization after the hold closes goes to payment review and never confirms the booking.
6. Booking, inventory, payment, expiry and webhook operations must be transactional or conditional, idempotent, and safe against retries and races.
7. Commission terms are snapshotted at booking time; future rule changes do not rewrite historic bookings.
8. Only verified/approved owners may publish properties, subject to admin policy.
9. India-specific tax, KYC, payout, refund and payment-provider requirements must be validated before production. Avoid hard-coded legal/tax assumptions.

## Approved property categories

Owner listings and guest search support exactly these categories: `HOTEL` (Hotel), `RESORT` (Resort), `HOMESTAY` (Homestay), `GUEST_HOUSE` (Guest House), `HOSTEL` (Hostel), `APARTMENT` (Apartment), and `VILLA` (Villa). Legacy properties may have a null category until an owner edits them. No additional category is approved.

## Owner verification scope

Phase 1 includes an owner application, administrative review, approval/rejection/needs-information decisions, and auditable status history. Owners may revise and resubmit rejected or needs-information applications through the dedicated resubmission flow. This is administrative owner verification; it does not collect government identity documents or provide third-party KYC verification.

Document-based KYC submission, provider selection, eligibility rules, document access/retention, and legal interpretations are Phase 2 dependencies. The existing `OwnerVerification.documentReference` field is not an implemented document-submission workflow. Applicable KYC requirements remain a production launch gate after qualified business/legal/provider review.

## Owner-approval workflow

**User decision recorded 2026-12-16:** create the request as `PENDING_OWNER_APPROVAL` and hold the requested inventory for exactly two hours. Rejection or timeout releases the hold. Approval creates the payment record and starts an exact 15-minute payment window while retaining the hold. If payment expires, expire the booking/payment and release inventory. A booking is confirmed only after server-side verification of a captured Razorpay payment. No payment is collected before approval.

## Open decisions before production

- Cancellation and refund policy, including property-specific variations.
- Production payment configuration and verified Razorpay webhook delivery.
- Commission percentage, calculation basis, taxes on commission, and settlement timing.
- GST/invoice treatment, owner KYC requirements and applicable marketplace obligations.
- Payment provider account approval and production webhook configuration.
- Maps/geocoding, email/SMS/WhatsApp notification providers and hosting.
