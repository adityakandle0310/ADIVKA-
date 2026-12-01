# ADIVKA — Software Requirements Specification (SRS)

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Purpose and scope
This SRS defines the software requirements for the ADIVKA accommodation marketplace. It covers the guest web application, owner portal, admin portal, backend REST API, database, payment integration, media storage, and supporting operational services.

## 2. Product perspective
The initial system is a web-based client-server application:
- React frontend with React Router.
- Node.js and Express REST API.
- MongoDB Atlas with Mongoose.
- JWT-based authentication and bcrypt password hashing.
- Razorpay payment integration, subject to account approval and compliance.
- Cloudinary for property media.
- Google Maps or Mapbox for location display and geocoding, subject to provider selection.

Express is the backend server. It does not replace a frontend build tool. Select and document a React build setup separately; do not assume Express is a bundler.

## 3. User classes
- Guest: searches and books accommodation.
- Owner: manages owned/assigned properties and reservations.
- Admin: moderates and operates the marketplace.
- Support/finance staff: limited operational permissions where enabled.

## 4. Functional requirements

### 4.1 Identity and access
- FR-AUTH-01: Register with validated contact details and password.
- FR-AUTH-02: Hash passwords using bcrypt or a currently recommended password-hashing configuration.
- FR-AUTH-03: Authenticate and issue short-lived access credentials; define refresh-token strategy.
- FR-AUTH-04: Support logout and token/session invalidation.
- FR-AUTH-05: Enforce role-based access and resource ownership on every protected API.
- FR-AUTH-06: Provide password reset and contact verification workflows before production.

### 4.2 Guest discovery
- FR-SEARCH-01: Search by destination, check-in, check-out, and guest/room counts.
- FR-SEARCH-02: Filter by price, rating, amenities, property type, and relevant policies.
- FR-SEARCH-03: Sort by relevance, price, rating, and distance where location data supports it.
- FR-SEARCH-04: Validate date order, occupancy limits, and destination input.
- FR-SEARCH-05: Revalidate price and inventory before creating a booking.

### 4.3 Property and room information
- FR-PROP-01: Display property address/area, description, amenities, policies, images, and map location.
- FR-PROP-02: Display room types, occupancy, bed configuration, included facilities, and restrictions.
- FR-PROP-03: Display taxes, fees, discounts, and final total distinctly.
- FR-PROP-04: Show verification/publication status where appropriate.

### 4.4 Owner portal
- FR-OWNER-01: Owner can submit profile and verification information.
- FR-OWNER-02: Owner can create and update multiple properties.
- FR-OWNER-03: Owner can create room types and configure capacity.
- FR-OWNER-04: Owner can manage date-based rates and inventory.
- FR-OWNER-05: Owner can view and process reservations within allowed rules.
- FR-OWNER-06: Owner can view booking, occupancy, and revenue summaries.
- FR-OWNER-07: Owner can manage listing images and property policies.

### 4.5 Booking and payment
- FR-BOOK-01: Create a time-limited inventory hold after final validation.
- FR-BOOK-02: Calculate price on the server and persist a booking price snapshot.
- FR-BOOK-03: Create payment orders on the server using provider credentials stored in secrets.
- FR-BOOK-04: Verify payment signatures server-side.
- FR-BOOK-05: Process provider webhooks with signature verification and idempotency.
- FR-BOOK-06: Confirm booking only when payment and inventory conditions are satisfied.
- FR-BOOK-07: Expire abandoned holds and release inventory safely.
- FR-BOOK-08: Support cancellation and refund states according to policy.
- FR-BOOK-09: Maintain audit events for all booking/payment state transitions.

### 4.6 Reviews, wishlist, and support
- FR-ENG-01: Permit eligible guests to create one or more reviews according to defined policy.
- FR-ENG-02: Allow guests to save/remove properties from a wishlist.
- FR-ENG-03: Allow guests to create and track support tickets.
- FR-ENG-04: Allow admins to moderate reported reviews and respond to support cases.

### 4.7 Administration
- FR-ADMIN-01: Search and manage users, owners, and properties.
- FR-ADMIN-02: Review property submissions and verification evidence.
- FR-ADMIN-03: Monitor bookings, payment status, refunds, and disputes.
- FR-ADMIN-04: Manage commissions, promotions, and platform configuration with audit logs.
- FR-ADMIN-05: View operational and financial reports with role restrictions.

## 5. Non-functional requirements
- Security: server-side authorization, input validation, secure headers, rate limits, safe secret handling, verified webhooks.
- Reliability: idempotent payment and booking operations; retry/reconciliation procedures.
- Performance: define measurable API and page-load targets after expected traffic and hosting are selected.
- Availability: define production SLO and recovery objectives before launch.
- Accessibility: target WCAG 2.2 AA for core guest and owner flows.
- Maintainability: modular code, documented interfaces, linting, automated tests, migrations/seed strategy.
- Compatibility: support current stable desktop and mobile browsers.
- Privacy: collect only necessary personal data, define retention/deletion and access procedures.

## 6. Data requirements
Core entities: User, OwnerProfile, Property, RoomType, InventoryDay, RatePlan, Booking, Payment, Refund, Review, Coupon, Wishlist, Notification, SupportTicket, Payout, AuditEvent.

## 7. Constraints and dependencies
Payment, maps, email/SMS, and image services depend on third-party accounts, API limits, regional availability, and contractual terms. Production use requires legal review of privacy, consumer, tax, payment, and marketplace obligations.

## 8. Acceptance criteria
Requirements are accepted when traceable tests demonstrate expected behavior, including negative paths, permission boundaries, concurrent booking attempts, payment webhook replay, and cancellation/refund scenarios.
