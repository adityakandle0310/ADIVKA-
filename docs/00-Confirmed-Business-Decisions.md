# ADIVKA — Confirmed Business Decisions

**Version:** 1.0  
**Confirmed:** 2026-12-01  
**Status:** Approved baseline for product and technical planning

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
3. Owner-approval mode remains `PENDING_OWNER_APPROVAL` until an authorized owner approves within the configured deadline.
4. Rejection, timeout, failed inventory revalidation and refunds must be handled with explicit states, audit events and idempotent provider processing.
5. Commission terms are snapshotted at booking time; future rule changes do not rewrite historic bookings.
6. Only verified/approved owners may publish properties, subject to admin policy.
7. India-specific tax, KYC, payout, refund and payment-provider requirements must be validated before production. Avoid hard-coded legal/tax assumptions.

## Open decisions before production

- Cancellation and refund policy, including property-specific variations.
- Owner approval deadline and payment authorization/capture strategy.
- Commission percentage, calculation basis, taxes on commission, and settlement timing.
- GST/invoice treatment, owner KYC requirements and applicable marketplace obligations.
- Payment provider account approval and production webhook configuration.
- Frontend build tool (Express remains backend; it does not replace a React bundler).
- Maps/geocoding, email/SMS/WhatsApp notification providers and hosting.
