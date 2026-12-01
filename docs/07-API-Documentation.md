# ADIVKA — REST API Specification

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)  
**Base path:** `/api/v1`

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. API conventions
- JSON request and response bodies.
- HTTPS in every non-local environment.
- Standard error shape: `{ "error": { "code": "VALIDATION_ERROR", "message": "Readable message", "details": [] }, "requestId": "..." }`.
- Use appropriate HTTP status codes.
- Validate all inputs on the server.
- Paginate collection endpoints.
- Use an idempotency key for booking/payment creation.
- Never expose password hashes, provider secrets, private verification documents, or internal-only fields.

## 2. Authentication
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Create guest account |
| POST | `/auth/login` | Authenticate |
| POST | `/auth/refresh` | Refresh credentials, if refresh-token design is selected |
| POST | `/auth/logout` | Revoke session/refresh token |
| POST | `/auth/forgot-password` | Start password reset |
| POST | `/auth/reset-password` | Complete password reset |

## 3. Guest discovery and properties
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/properties` | Search/filter properties |
| GET | `/properties/:propertyId` | Property detail |
| GET | `/properties/:propertyId/availability` | Check availability for dates |
| GET | `/properties/:propertyId/room-types` | Room options |
| GET | `/me/wishlist` | Get wishlist |
| POST | `/me/wishlist/:propertyId` | Add property |
| DELETE | `/me/wishlist/:propertyId` | Remove property |

Search query parameters should include destination, checkIn, checkOut, adults, children, rooms, page, limit, sort, and selected filters. Define date and timezone semantics consistently.

## 4. Booking and payment
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/bookings/holds` | Validate and create expiring inventory hold |
| POST | `/bookings` | Create booking against valid hold |
| GET | `/bookings` | Current guest's bookings |
| GET | `/bookings/:bookingId` | Authorized booking detail |
| POST | `/bookings/:bookingId/cancel` | Request cancellation |
| POST | `/payments/orders` | Create provider order server-side |
| POST | `/payments/verify` | Verify payment result server-side |
| POST | `/webhooks/razorpay` | Receive signed provider events |

Webhook routes must verify the raw request body according to provider requirements, validate signatures, deduplicate event IDs, and respond safely to retries.

## 5. Owner APIs
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/owner/properties` | List properties accessible to owner |
| POST | `/owner/properties` | Create property |
| PATCH | `/owner/properties/:id` | Update property |
| POST | `/owner/properties/:id/submit` | Submit for review |
| POST | `/owner/properties/:id/room-types` | Create room type |
| PATCH | `/owner/room-types/:id` | Update room type |
| PUT | `/owner/room-types/:id/inventory` | Update date-based inventory |
| GET | `/owner/bookings` | List relevant bookings |
| GET | `/owner/analytics` | Owner dashboard metrics |

Every owner endpoint must verify ownership/assignment server-side.

## 6. Admin APIs
Examples:
- `GET /admin/properties?status=pending`
- `POST /admin/properties/:id/approve`
- `POST /admin/properties/:id/reject`
- `POST /admin/properties/:id/suspend`
- `GET /admin/bookings`
- `GET /admin/payments`
- `POST /admin/refunds`
- `GET /admin/reports`

Admin actions require permission checks, reason capture where appropriate, and audit events.

## 7. Example booking hold request
```json
{
  "roomTypeId": "ROOM_TYPE_ID",
  "checkIn": "2027-01-10",
  "checkOut": "2027-01-12",
  "rooms": 1,
  "guests": { "adults": 2, "children": 0 },
  "ratePlanId": "RATE_PLAN_ID"
}
```

The server must derive the user identity from the authenticated context, calculate the price, verify inventory for every night, and return a hold ID and expiry. The client must not submit an authoritative total or user ID.

## 8. API work still required
For each endpoint, add complete request/response schemas, authentication scope, validation rules, status codes, rate limits, idempotency behavior, and example errors. Publish an OpenAPI 3 specification before external integration.

## 7. Confirmation and commission API requirements

- Owner property create/update APIs must accept and validate `confirmationMode` (`INSTANT` or `OWNER_APPROVAL`) subject to owner permissions and admin policy.
- Booking create/status APIs must return the backend-authoritative state, including `PENDING_OWNER_APPROVAL` where applicable.
- Provide an owner action endpoint to approve or reject a pending booking; enforce property ownership, deadline, idempotency, and inventory revalidation.
- Admin APIs must manage commission rules with authorization and audit logging.
- Booking responses and owner finance views must use the booking's immutable commission snapshot, not a newly edited global commission rate.
