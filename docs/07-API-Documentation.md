# ADIVKA — REST API Specification

**Document status:** Updated implementation contract (business rules confirmed 2026-12-16)
**API style:** REST
**Base path:** `/api/v1`
**Implementation:** NestJS + TypeScript
**API documentation:** OpenAPI/Swagger

## Confirmed Business Decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. The applicable property or booking policy determines the mode, and the backend enforces it.
- **Revenue model:** Commission on bookings. Authorized admins can configure commission rates and calculation bases. The applicable commission terms are snapshotted on each booking. Owner subscription revenue is excluded from the initial model.
- **Brand:** ADIVKA.

## 1. API Conventions

- Use REST endpoints under `/api/v1`.
- Use JSON for request and response bodies unless a specific upload or provider requirement requires another content type.
- Require HTTPS in all non-local environments.
- Implement the API using NestJS controllers, services, guards, and validation pipes.
- Publish API contracts through OpenAPI/Swagger.
- Use shared Zod schemas where appropriate and NestJS validation pipes for server-side validation.
- Use appropriate HTTP status codes.
- Validate all input on the server.
- Apply pagination to collection endpoints.
- Use consistent sorting, filtering, and pagination conventions.
- Use idempotency keys for operations that create bookings, initiate payments, process refunds, or perform other financially sensitive actions.
- Never expose password hashes, authentication secrets, payment-provider secrets, private owner documents, or internal-only fields.
- Derive the authenticated user's identity and permissions from the verified server-side authentication context.
- Apply rate limits to authentication-sensitive, public, and financially sensitive endpoints.

### Standard response conventions

Successful responses should use consistent resource representations.

Example:

```json
{
  "data": {
    "id": "RESOURCE_ID",
    "status": "ACTIVE"
  }
}
```

Paginated responses should include pagination metadata.

Example:

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

Standard error format:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Readable error message",
    "details": []
  },
  "requestId": "REQUEST_ID"
}
```

Error codes must be stable and documented. Do not expose stack traces, SQL errors, provider secrets, or sensitive internal implementation details.

### HTTP status conventions

| Status | Meaning |
|---|---|
| 200 | Successful request |
| 201 | Resource created |
| 202 | Request accepted for asynchronous processing |
| 204 | Successful request with no response body |
| 400 | Invalid request |
| 401 | Authentication required or invalid |
| 403 | Authenticated but not authorized |
| 404 | Resource not found or not accessible |
| 409 | State conflict, inventory conflict, or duplicate operation |
| 422 | Valid request format but business-rule validation failed |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |
| 502/503 | Upstream provider or service unavailable |

## 2. Authentication and User Identity

ADIVKA must use the approved managed authentication/session library.

The authentication provider is responsible for the configured authentication lifecycle, such as registration, login, logout, session management, and password recovery where supported.

The API must validate authenticated sessions or tokens according to the selected provider's integration requirements.

The following are logical authentication capabilities, not a requirement to implement custom authentication endpoints:

- Guest registration and login.
- Session creation and termination.
- Session validation and renewal.
- Password recovery, if supported by the selected provider.
- Secure account management.

### Authorization rules

- Support Guest, Owner, and Admin roles.
- Enforce role-based and resource-level permissions on the backend.
- Prevent public admin registration.
- Verify owner-property relationships for every owner operation.
- Restrict administrative operations to explicitly authorized administrators.
- Do not trust client-supplied user IDs, roles, or ownership claims.
- Apply additional permission checks to financial and verification operations.

## 3. Guest Discovery and Property APIs

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/properties` | Search and filter published properties |
| GET | `/properties/:propertyId` | Retrieve property details |
| GET | `/properties/:propertyId/availability` | Check availability for dates |
| GET | `/properties/:propertyId/room-types` | Retrieve available room options |
| GET | `/me/wishlist` | Retrieve the authenticated guest's wishlist |
| POST | `/me/wishlist/:propertyId` | Add a property to wishlist |
| DELETE | `/me/wishlist/:propertyId` | Remove a property from wishlist |

### Search query parameters

The property search endpoint should support:

- `destination`
- `checkIn`
- `checkOut`
- `adults`
- `children`
- `rooms`
- `page`
- `limit`
- `sort`
- Selected property filters, such as amenities and property type.

The current implementation supports city, dates, guest/room counts, availability, price bounds, amenities, category, sorting, and pagination. The `category` filter accepts exactly `HOTEL`, `RESORT`, `HOMESTAY`, `GUEST_HOUSE`, `HOSTEL`, `APARTMENT`, or `VILLA`. Owner property creation requires one of these categories. Existing records may remain null until edited; a category-filtered search omits them.

### Date and timezone rules

- Use ISO 8601 date format (`YYYY-MM-DD`) for accommodation check-in and check-out dates.
- Treat check-in as inclusive and check-out as exclusive.
- Calculate booked nights using the property's applicable local calendar.
- The initial India launch uses `Asia/Kolkata` for property-local date interpretation.
- Store event timestamps in UTC.
- Validate that check-out occurs after check-in.
- Validate guest counts, room counts, and booking limits on the server.

Only published and approved properties should appear in public search results.

## 4. Booking and Payment APIs

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/bookings/holds` | Validate availability and create an expiring inventory hold |
| GET | `/bookings/holds/:holdId` | Retrieve an authorized hold |
| DELETE | `/bookings/holds/:holdId` | Release an eligible hold |
| POST | `/bookings` | Create a booking against a valid hold |
| GET | `/bookings` | Retrieve the authenticated guest's bookings |
| GET | `/bookings/:bookingId` | Retrieve an authorized booking |
| POST | `/bookings/:bookingId/cancel` | Request cancellation |
| GET | `/bookings/owner` | List bookings for properties owned by the authenticated owner |
| POST | `/bookings/:id/approve` | Approve a pending owner-approval booking before its deadline |
| POST | `/bookings/:id/reject` | Reject a pending owner-approval booking before its deadline |
| POST | `/payments/bookings/:bookingId/order` | Create a Razorpay Test Mode order for an eligible booking |
| POST | `/payments/verify` | Verify checkout signature, provider payment and inventory server-side |
| POST | `/payments/bookings/:bookingId/reconcile` | Reconcile a guest's provider payment attempt |
| POST | `/webhooks/razorpay` | Receive signed Razorpay events |
| GET | `/admin/payments/review` | Paginated admin queue for `PAYMENT_REVIEW_REQUIRED` bookings; optional payment-status and text filters |
| GET | `/admin/payments/:paymentId` | Inspect provider IDs, booking/hold history, refunds and related audit records |
| POST | `/admin/payments/:paymentId/review` | Re-fetch provider state and run the existing payment/inventory confirmation checks; requires a reason |
| POST | `/admin/payments/:paymentId/refunds` | Initiate an admin-authorized full or partial refund; requires a reason and `Idempotency-Key` header |
| POST | `/admin/refunds/:refundId/reconcile` | Fetch provider refund state and reconcile the local refund/payment records |

### Booking creation requirements

The server must:

1. Validate the authenticated guest.
2. Verify the inventory hold and its expiry.
3. Revalidate room availability and pricing.
4. Determine the applicable booking confirmation mode.
5. Calculate the amount on the server.
6. Create the booking and associated records transactionally where appropriate.
7. Return the authoritative booking and payment states.

The browser must never supply authoritative values for:

- User identity.
- Property ownership.
- Booking confirmation status.
- Inventory availability.
- Final payable amount.
- Commission amount.
- Payment success or refund completion.

### Booking confirmation modes

The property or applicable booking policy determines the confirmation mode.

**Instant confirmation:**

- The backend validates the hold and inventory.
- Payment is verified server-side.
- The booking is confirmed only after all applicable conditions succeed.
- A browser redirect or frontend payment callback must never independently confirm a booking.

**Owner approval:**

- Create a pending booking request without creating a payment order or collecting payment.
- Hold required inventory for exactly two hours; the backend enforces this deadline on every owner action.
- Only the property's owner or an authorized administrator can approve or reject. Decision operations are transactional and safe to retry.
- Approval creates the payment record and starts an exact 15-minute guest payment window while retaining inventory. A server-side Razorpay order is created when the guest starts payment.
- Rejection or the two-hour timeout releases the hold. If the guest misses the payment deadline, expire the booking and payment and release inventory exactly once.
- Confirm only after server-side Razorpay verification confirms captured payment while the hold remains valid. Late authorization/capture or inconsistent inventory goes to payment review and cannot confirm.
- Guest and owner receive idempotent in-app notifications; lifecycle email templates are processed by the existing notification worker.

### Separate state management

Booking, payment, and refund states must be maintained independently.

Illustrative booking states:

- `PENDING_PAYMENT`
- `PENDING_OWNER_APPROVAL`
- `CONFIRMED`
- `REJECTED`
- `EXPIRED`
- `CANCELLED`
- `REFUND_PENDING`
- `REFUNDED`

Illustrative payment states:

- `CREATED`
- `PENDING`
- `AUTHORIZED`
- `CAPTURED`
- `FAILED`
- `REFUND_PENDING`
- `PARTIALLY_REFUNDED`
- `REFUNDED`

These states must be finalized against the approved booking/payment workflow and actual provider capabilities. Do not treat the illustrative lists as permission to introduce conflicting transitions.

### Payment verification and webhooks

- Create payment orders on the server.
- Verify provider responses server-side.
- Verify webhook signatures using the provider's documented procedure.
- Preserve the raw request body where required for signature verification.
- Deduplicate provider event IDs.
- Process repeated webhook deliveries idempotently.
- Record provider references and processing outcomes.
- Reconcile pending or inconsistent payment records.
- Never expose provider secrets to the frontend.
- Do not treat a frontend callback as proof of payment.

### Refund requirements

- Refunds must be authorized and tied to the applicable booking and payment.
- Refund requests must be idempotent.
- Record provider refund references and outcomes.
- Support partial refunds if approved by the business rules.
- Maintain auditable refund state transitions.
- Do not mark a refund completed solely because a request was submitted to the provider.

The admin payment and refund routes require an authenticated `ADMIN` role and Zod-validated requests. A refund amount is expressed in minor currency units; omitting `amountMinor` requests the remaining refundable balance. The service reserves `REQUESTED`, `PENDING_REVIEW`, `SUBMITTED`, and `PROCESSED` amounts under a PostgreSQL payment-row lock and serializable transaction. The total reserved plus processed amount cannot exceed the verified capture. The same `Idempotency-Key` and request body replay the existing refund; using that key with a different body is rejected.

Razorpay refund acceptance is recorded as `SUBMITTED`. Only a separate provider fetch or a valid `refund.processed` webhook can change it to `PROCESSED`; provider timeouts keep the amount reserved until retry or reconciliation. `refund.failed` releases the reservation. Partial and full refund state is reflected on the Payment record, while the Booking state remains unchanged. No booking is confirmed by an admin status override: review invokes the existing verified-capture and active-inventory path, and an expired/released hold remains in payment review.

## 5. Owner APIs

The table below is the target API surface from the requirements baseline. The routes currently implemented in this repository are listed separately below; entries that have no implemented route are not evidence of completed functionality.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/owner/profile` | Retrieve owner profile |
| PATCH | `/owner/profile` | Update permitted profile fields |
| GET | `/owner/verification` | Retrieve verification status |
| POST | `/owner/verification/documents` | Submit verification documents securely |
| GET | `/owner/properties` | List properties accessible to the owner |
| POST | `/owner/properties` | Create a property |
| GET | `/owner/properties/:id` | Retrieve an accessible property |
| PATCH | `/owner/properties/:id` | Update an accessible property |
| POST | `/owner/properties/:id/submit` | Submit a property for review |
| POST | `/owner/properties/:id/room-types` | Create a room type |
| PATCH | `/owner/room-types/:id` | Update a room type |
| PUT | `/owner/room-types/:id/inventory` | Update date-based inventory |
| GET | `/owner/bookings` | List bookings for accessible properties |
| GET | `/owner/bookings/:bookingId` | Retrieve an authorized booking |
| POST | `/owner/bookings/:bookingId/approve` | Approve a pending booking |
| POST | `/owner/bookings/:bookingId/reject` | Reject a pending booking |
| GET | `/owner/analytics` | Retrieve owner dashboard metrics |
| GET | `/owner/finance` | Retrieve authorized financial summaries |
| GET | `/owner/payouts` | List payout and settlement records for the authenticated owner |
| GET | `/owner/payouts/:payoutId` | Retrieve an authorized payout with its booking allocations and adjustments |

### Implemented owner routes

All routes are under `/api/v1` and require an authenticated owner, except `POST /owners/apply`, which requires a guest account.

| Method | Endpoint | Current behavior |
|---|---|---|
| POST | `/owners/apply` | Create one pending owner application for a guest account. |
| GET | `/owners/me` | Retrieve the authenticated owner's profile and recent verification history. |
| PATCH | `/owners/me` | Update the permitted profile fields while review is not finalized. |
| POST | `/owners/me/resubmit` | Resubmit a rejected or needs-information application with an updated business name; clears the current review note and creates a new pending history entry. |
| GET | `/owner/properties` | List the authenticated owner's properties. |
| POST | `/owner/properties` | Create a property draft. |
| PATCH | `/owner/properties/:id` | Update an owned property draft. |
| POST | `/owner/properties/:id/submit` | Submit an eligible owned property for review. |
| PATCH | `/owner/properties/:id/withdraw` | Withdraw an owned property from review/publication. |
| POST | `/owner/properties/:id/room-types` | Add a room type to an owned property. |
| PATCH | `/owner/properties/room-types/:roomTypeId` | Update an owned room type. |
| POST | `/owner/properties/room-types/:roomTypeId/deactivate` | Safely deactivate an owned room type. |
| POST | `/owner/properties/room-types/:roomTypeId/activate` | Reactivate an owned room type. |
| PUT | `/owner/properties/:id/policies` | Update policies for an owned property. |
| POST | `/owner/properties/:id/images` | Upload an image for an owned property. |
| PUT | `/owner/properties/:id/images/order` | Reorder images for an owned property. |
| DELETE | `/owner/properties/:id/images/:imageId` | Remove an image from an owned property. |
| PUT | `/owner/properties/room-types/:roomTypeId/inventory` | Update inventory for an owned room type. |
| GET | `/bookings/owner` | List bookings associated with the authenticated owner's properties. |
| POST | `/bookings/:id/approve` | Approve a pending request; admins are allowed, and owner actions are scoped to the owner's property. |
| POST | `/bookings/:id/reject` | Reject a pending request; admins are allowed, and owner actions are scoped to the owner's property. |

The owner resubmission endpoint does not upload or accept identity documents. Document-based KYC is a Phase 2 workflow and must not be inferred from `OwnerVerification.documentReference`.

### Owner API security requirements

- Verify owner identity and verification status.
- Verify property ownership or explicit assignment for every resource operation.
- Prevent access to another owner's private property, guest, booking, and financial information.
- Enforce owner-level authorization on every finance and payout endpoint. Owners may access only their own payout records, payout items, adjustments, and settlement information.
- Prevent unverified or unapproved owners from publishing properties.
- Restrict changes to confirmation modes and booking policies according to approved business and admin policies.
- Record sensitive owner actions in the audit log.

### Owner booking approval requirements

- Only the associated property owner or an administrator may approve or reject a booking.
- Only bookings in an eligible pending state can be acted upon.
- Enforce the two-hour approval deadline in the backend.
- Approval requires an active inventory hold and transactionally extends it to the 15-minute payment deadline.
- Make approval and rejection operations idempotent.
- Record the actor, timestamp, decision, and relevant reason.
- Require server-verified captured payment to confirm; late provider events go to payment review.

## 6. Admin APIs

Administrative endpoints require explicit permissions, appropriate validation, and audit logging.

### Property and owner management

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/properties` | Search and filter properties |
| POST | `/admin/properties/:id/approve` | Approve a property |
| POST | `/admin/properties/:id/reject` | Reject a property |
| POST | `/admin/properties/:id/suspend` | Suspend a property |
| GET | `/admin/owners` | List owners |
| GET | `/admin/owners/:id/verification` | Review owner verification |
| POST | `/admin/owners/:id/verification/approve` | Approve owner verification |
| POST | `/admin/owners/:id/verification/reject` | Reject owner verification |

### Booking and financial management

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/payments/review` | Paginated payment-review queue |
| GET | `/admin/payments/:paymentId` | Inspect payment, booking, provider references, refunds and audit history |
| POST | `/admin/payments/:paymentId/review` | Reconcile provider state and inventory with a mandatory reason |
| POST | `/admin/payments/:paymentId/refunds` | Submit an idempotent full or partial Razorpay refund with a mandatory reason |
| POST | `/admin/refunds/:refundId/reconcile` | Reconcile provider refund state |
| GET | `/admin/commissions/rules` | List commission rules |
| POST | `/admin/commissions/rules` | Create a commission rule |
| PATCH | `/admin/commissions/rules/:id` | Update an eligible commission rule |
| GET | `/admin/commissions` | Retrieve commission records |
| GET | `/admin/payouts` | Retrieve payout and settlement records |
| GET | `/admin/payouts/:id` | Retrieve payout details, including associated payout items and adjustments |
| POST | `/admin/payouts` | Create an owner payout from eligible settlement records |
| POST | `/admin/payouts/:id/approve` | Approve a payout through an authorized finance workflow |
| POST | `/admin/payouts/:id/execute` | Initiate an approved payout through the configured payout provider |
| POST | `/admin/payouts/:id/adjustments` | Create an auditable adjustment associated with a payout |
| GET | `/admin/reports` | Retrieve administrative reports |

### Admin security requirements

- Enforce explicit admin permissions for each operation.
- Capture reasons for sensitive actions where appropriate.
- Record actor, action, timestamp, affected resource, and outcome.
- Protect owner documents and financial information.
- Do not allow unauthorized modification of completed financial records.

### Commission requirements

- Authorized admins may configure commission rates and calculation bases.
- Validate commission rules before activation.
- Apply the applicable rule when a booking is created.
- Snapshot the commission rule reference, rate, calculation basis, calculated amount, and currency on the booking or associated immutable financial record.
- Historical booking commissions must not change when a global commission rule is edited.
- Owner finance views must use the booking's stored commission snapshot.
- Tax treatment and settlement calculations must follow approved India-specific financial rules.

## 7. Example Booking Hold Request

Request:

```json
{
  "roomTypeId": "ROOM_TYPE_ID",
  "checkIn": "2027-01-10",
  "checkOut": "2027-01-12",
  "rooms": 1,
  "guests": {
    "adults": 2,
    "children": 0
  },
  "ratePlanId": "RATE_PLAN_ID"
}
```

The authenticated user's identity must come from the verified server-side session or authentication context.

The server must:

1. Validate the room type and rate plan.
2. Validate check-in and check-out dates.
3. Verify room availability for every booked night.
4. Calculate the price and applicable charges.
5. Apply the applicable inventory concurrency controls.
6. Create a time-limited inventory hold.
7. Return the hold ID, expiry timestamp, and server-calculated quote.

Example response:

```json
{
  "data": {
    "holdId": "HOLD_ID",
    "status": "ACTIVE",
    "expiresAt": "2027-01-01T10:15:00Z",
    "currency": "INR",
    "quote": {
      "subtotal": "5000.00",
      "taxes": "PENDING_CONFIGURATION",
      "total": "PENDING_CONFIGURATION"
    }
  }
}
```

The example illustrates the response structure only. Actual tax and pricing fields must use approved business rules and validated calculations. Do not return placeholder monetary values in production.

## 8. Validation, Idempotency, and Rate Limiting

### Validation

- Validate path parameters, query parameters, request bodies, and uploaded files.
- Validate IDs and ensure referenced resources exist and are accessible.
- Validate date ranges, quantities, money values, and supported enum values.
- Enforce business rules on the backend.
- Return consistent validation errors.

### Idempotency

Use idempotency keys for operations where duplicate requests could create financial or inventory inconsistencies.

At minimum, apply idempotency to:

- Booking creation.
- Payment order creation.
- Payment verification processing.
- Refund initiation.
- Owner booking approval and rejection.
- Payout creation.
- Payout approval.
- Payout execution and provider retry processing.
- Payout adjustment creation and application.
- Webhook event processing.

Idempotency records must be scoped appropriately, persisted safely, and protected against concurrent duplicate requests.

### Rate limiting

Apply suitable rate limits to:

- Authentication-sensitive operations.
- Public search endpoints.
- Availability and quote endpoints.
- Booking and payment operations.
- Upload endpoints.
- Administrative operations.

Rate-limit policies should account for abuse prevention without disrupting legitimate booking workflows.

## 9. API Work Still Required

Before external integration or production launch, complete the following:

1. Define full request and response schemas for every implemented endpoint.
2. Document authentication and authorization requirements.
3. Document validation rules and business constraints.
4. Define success and error status codes.
5. Define rate limits and idempotency behavior.
6. Add example requests and responses.
7. Document booking, payment, refund, and commission state transitions.
8. Verify webhook signature and retry behavior against Razorpay documentation.
9. Generate and publish the OpenAPI 3 specification.
10. Add automated API contract and integration tests.
11. Keep API documentation synchronized with NestJS implementation.

## 10. India Launch and Production Dependencies

Before production release, confirm:

- INR as the supported launch currency.
- GST and applicable tax presentation.
- Invoice generation requirements.
- Owner KYC and verification requirements.
- Commission taxation and settlement treatment.
- Cancellation and refund policies.
- Razorpay production account approval and webhook configuration.
- Owner approval response deadline and inventory-retention policy.
- Privacy, retention, and applicable legal obligations.

Do not hard-code unverified tax rates, legal interpretations, payment-provider assumptions, or financial policies.

The API must implement only approved business rules and validated provider capabilities.
