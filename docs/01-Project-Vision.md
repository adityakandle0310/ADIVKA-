# ADIVKA — Project Vision

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

**Purpose:** Establish the product direction and shared understanding for the ADIVKA hotel-booking marketplace.

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property or applicable rate/booking policy must be configured as either `INSTANT` or `OWNER_APPROVAL`. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is included in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Product vision

ADIVKA is a multi-sided hotel and accommodation booking marketplace that helps travellers discover, compare, and book suitable stays while giving independent property owners practical tools to manage listings, rooms, availability, reservations, and business performance.

ADIVKA takes inspiration from the general hotel-marketplace model used by services such as OYO, but will use its own brand, user experience, business rules, and implementation.

## 2. Problem statement

Travellers can face unclear final prices, inconsistent property information, uncertain room availability, and difficulty resolving booking issues. Independent property owners may lack accessible tools for online distribution, inventory management, and customer acquisition.

ADIVKA aims to address these problems through transparent pricing, structured property information, reliable availability controls, clear booking status, and role-specific dashboards.

## 3. Product goals

- Let guests search and compare accommodation using location, dates, occupancy, price, amenities, and ratings.
- Present clear room-level pricing, taxes, fees, policies, and availability before payment.
- Prevent overlapping confirmed reservations for the same inventory.
- Support both instant booking confirmation and owner approval workflows.
- Give owners control over properties, rooms, rates, inventory, and reservations.
- Give administrators tools for owner/property verification, moderation, disputes, refunds, commission configuration, and marketplace oversight.
- Apply configurable booking commissions and preserve the applicable commission calculation on each booking.
- Build a secure, maintainable platform that can be extended over time.

## 4. Business decisions and planning assumptions

| Area | Decision or assumption | Status |
|---|---|---|
| Launch geography | India first; international expansion excluded from initial scope | Confirmed |
| Marketplace model | Independent multi-owner marketplace | Confirmed |
| Booking confirmation | Both `INSTANT` and `OWNER_APPROVAL` modes | Confirmed |
| Revenue model | Configurable commission on bookings; no owner subscription revenue in initial model | Confirmed |
| Commission calculation | Admin-configurable rate and calculation basis, snapshotted per booking | Confirmed |
| Brand | ADIVKA | Confirmed |
| Currency | India-focused currency and payment configuration; exact currency and rounding rules must be documented in implementation | Operational detail to finalize |
| Languages | English-first is a proposed initial approach; localization requirements remain to be finalized | Proposed |
| Payment provider | Razorpay is the planned India payment integration; production approval and supported payment flows must be validated | Planned; validation pending |

Confirmed decisions must be treated as binding requirements. Proposed approaches and operational details must not be treated as confirmed business commitments without explicit approval.

## 5. Primary user groups

1. **Guest/traveller:** Searches accommodation, compares properties, books stays, manages reservations, and requests support.
2. **Property owner/manager:** Completes verification, manages approved properties, rooms, rates, inventory, and booking requests.
3. **Platform administrator/support operator:** Oversees verification, listings, bookings, commissions, payment/refund exceptions, moderation, and support operations.

## 6. Product principles

- **Transparency:** Show the complete payable amount and applicable policies before the guest commits.
- **Reliability:** Inventory and payment states must be reconciled server-side.
- **Security:** Enforce authentication, authorization, and resource ownership on the backend, not merely in the UI.
- **Accountability:** Preserve an auditable record of booking, payment, cancellation, refund, and administrative events.
- **Usability:** Keep essential tasks understandable on mobile and desktop.
- **Fairness:** Communicate owner and guest policies clearly and enforce them consistently.
- **Consistency:** Use the approved technology stack and architecture documented in `design/technology.md`.
- **India-first operations:** Design initial payment, tax, support, and compliance workflows for the Indian launch market.

## 7. Success measures

- Search-to-property-detail conversion.
- Property-detail-to-booking conversion.
- Successful payment rate.
- Booking confirmation latency.
- Inventory conflict/double-booking rate (target: zero).
- Cancellation and refund processing time.
- Guest support resolution time.
- Number of active verified properties.
- Owner retention and activity.
- Booking failure and payment reconciliation exception rates.

Metrics should be measured using reliable backend events and clearly defined calculation methods.

## 8. Out of scope for the first release

- Flights, trains, and complete travel packages.
- Loyalty points and complex membership tiers.
- AI-generated dynamic pricing.
- International multi-currency settlement and international expansion.
- Native iOS/Android applications.
- Automated identity verification unless a suitable provider and legal basis are selected.
- Owner subscription revenue.

Out-of-scope items must not be introduced into the initial release without an explicit scope decision.

## 9. Open decisions and production dependencies

The following items require further confirmation or validation before the relevant production functionality is enabled:

- Cancellation and refund policy, including deadlines and partial-refund rules.
- Owner-approval deadline and payment authorization/capture strategy.
- Inventory retention policy while owner approval is pending.
- Commission percentage, calculation basis, applicable taxes, and settlement rules.
- GST, invoicing, owner KYC, marketplace obligations, and other applicable Indian regulatory requirements.
- Razorpay production approval, webhook configuration, and supported payment flows.
- Final notification channels and provider selection.
- Currency rounding and detailed financial calculation rules.
- Final language and localization requirements.
- Production hosting, backup, monitoring, and operational support arrangements.

These decisions must be documented and validated before production use. Implementation teams must not silently assume unresolved business, financial, legal, or operational rules.