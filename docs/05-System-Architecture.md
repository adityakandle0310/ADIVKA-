# ADIVKA — System Architecture

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Architecture style
Start with a modular monolith: one Express API organized into well-separated modules. This is simpler to build and deploy than microservices and can later be decomposed if scale and team structure justify it.

## 2. Logical architecture
```text
Browser
  └── React application (Guest / Owner / Admin routes)
        └── HTTPS REST API
              └── Express application
                    ├── Authentication & authorization
                    ├── Users and owner profiles
                    ├── Properties, rooms, rates, inventory
                    ├── Search and discovery
                    ├── Booking and inventory allocation
                    ├── Payments, refunds, payouts
                    ├── Reviews, support, notifications
                    └── Admin and reporting
                          ├── MongoDB Atlas
                          ├── Razorpay
                          ├── Cloudinary
                          ├── Maps/geocoding provider
                          └── Email/SMS provider (to be selected)
```

## 3. Technology decisions
| Layer | Proposed technology |
|---|---|
| Frontend | React |
| Routing | React Router |
| Frontend build | Select a supported build tool separately; Express is not a bundler |
| Backend | Node.js + Express |
| API style | REST, JSON, versioned under `/api/v1` |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Authentication | JWT/session strategy to be finalized; bcrypt password hashing |
| Payments | Razorpay |
| Images | Cloudinary |
| Maps | Google Maps or Mapbox — decision pending |
| Tests | Jest, Supertest, React Testing Library; Postman for manual/API checks |

## 4. Backend module boundaries
Each module should contain routes/controllers, validation schemas, service/business logic, and data access. Controllers should remain thin. Booking and payment business rules belong in services, not React components or route handlers.

## 5. Booking consistency
MongoDB transactions may be used where supported by the Atlas deployment configuration. Do not rely on transactions alone to prevent overselling: design explicit date-level inventory allocation, expiring holds, atomic conditional updates, and idempotency. Test simultaneous requests for the last available room.

Suggested sequence:
1. Validate request and calculate authoritative price.
2. Atomically reserve inventory for every night or fail without partial allocation.
3. Create booking and hold expiry.
4. Create payment order server-side.
5. Verify payment through provider signature/API and webhook.
6. Confirm booking idempotently.
7. On failure/expiry, release hold safely and reconcile late payment events.

The exact transaction and locking implementation must be validated against MongoDB's supported atomic operations and schema design.

## 6. Deployment topology
Initial deployment may use a static frontend host/CDN and a Node.js API host, with managed MongoDB Atlas and Cloudinary. Keep development, staging, and production environments separate. Store secrets in environment/secret management, never in source control.

## 7. Observability
Use structured logs with request IDs; redact passwords, tokens, payment secrets, and unnecessary personal data. Monitor API errors, payment webhook failures, hold expiry jobs, booking confirmation delays, database health, and external provider failures.

## 8. Architecture decisions still required
- React build tool and frontend hosting.
- JWT access/refresh or secure cookie session design.
- Maps provider and email/SMS provider.
- Job scheduler/queue for hold expiry, notifications, and reconciliation.
- Production hosting, backups, monitoring, and recovery targets.
