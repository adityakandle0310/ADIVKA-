# ADIVKA — Project Vision

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)  
**Purpose:** Establish the product direction and shared understanding for the ADIVKA hotel-booking marketplace.

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Product vision
ADIVKA is a multi-sided hotel and accommodation booking marketplace that helps travellers discover, compare, and book suitable stays while giving property owners practical tools to manage listings, rooms, availability, reservations, and business performance.

ADIVKA takes inspiration from the general hotel-marketplace model used by services such as OYO, but will use its own brand, user experience, business rules, and implementation.

## 2. Problem statement
Travellers can face unclear final prices, inconsistent property information, uncertain room availability, and difficulty resolving booking issues. Independent property owners may lack accessible tools for online distribution, inventory management, and customer acquisition.

ADIVKA aims to address these problems through transparent pricing, structured property information, reliable availability controls, clear booking status, and role-specific dashboards.

## 3. Product goals
- Let guests search and compare accommodation using location, dates, occupancy, price, amenities, and ratings.
- Present clear room-level pricing, taxes, fees, policies, and availability before payment.
- Prevent overlapping confirmed reservations for the same inventory.
- Give owners control over properties, rooms, rates, inventory, and reservations.
- Give administrators tools for verification, moderation, disputes, refunds, and marketplace oversight.
- Build a secure, maintainable platform that can be extended over time.

## 4. Initial assumptions — must be confirmed
| Decision | Working assumption | Status |
|---|---|---|
| Launch geography | India first | Confirm |
| Marketplace model | Independent multi-owner marketplace | Confirm |
| Booking confirmation | Instant confirmation when payment and inventory checks succeed; owner approval may be added as a property-level option | Confirm |
| Revenue model | Commission per completed booking; optional subscription later | Confirm |
| Brand | ADIVKA working brand | Confirm |
| Currency | INR for initial launch | Confirm |
| Languages | English first; localization later | Confirm |

These are planning assumptions, not final business commitments.

## 5. Primary user groups
1. Guest/traveller
2. Property owner/manager
3. Platform administrator/support operator

## 6. Product principles
- Transparency: show the complete payable amount before the guest commits.
- Reliability: inventory and payment state must be reconciled server-side.
- Security: enforce authorization on the backend, not merely in the UI.
- Accountability: preserve an auditable record of booking, payment, cancellation, and refund events.
- Usability: keep essential tasks understandable on mobile and desktop.
- Fairness: communicate owner and guest policies clearly.

## 7. Success measures
- Search-to-property-detail conversion.
- Property-detail-to-booking conversion.
- Successful payment rate.
- Booking confirmation latency.
- Inventory conflict/double-booking rate (target: zero).
- Cancellation and refund processing time.
- Guest support resolution time.
- Active verified properties and owner retention.

## 8. Out of scope for the first release
- Flights, trains, and complete travel packages.
- Loyalty points and complex membership tiers.
- AI-generated dynamic pricing.
- International multi-currency settlement.
- Native iOS/Android applications.
- Automated identity verification unless a suitable provider and legal basis are selected.

## 9. Open decisions
Confirm the assumptions in Section 4 before production launch. Legal, tax, payment-provider, and marketplace obligations must be reviewed for the actual operating model and launch jurisdiction.
