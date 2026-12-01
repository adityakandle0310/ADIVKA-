# ADIVKA — AI Coding-Agent Instructions and Development Roadmap

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)  
**Audience:** Developers and AI coding assistants working in this repository.

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Product context
Build ADIVKA as an original multi-owner accommodation marketplace with Guest, Owner, and Admin experiences. Follow the requirements in `docs/`. Do not copy another company's branding, source code, proprietary text, or exact interface.

## 2. Mandatory engineering rules
1. Read the relevant documentation before implementing a feature.
2. Do not invent business rules where the docs say “pending”; ask for a decision or implement behind a clearly documented configuration.
3. Keep frontend and backend responsibilities separate.
4. The backend is authoritative for permissions, price, inventory, booking, payment, refunds, and commissions.
5. Never trust user IDs, roles, totals, discounts, or payment status supplied by the browser.
6. Never expose secrets or commit real `.env` files.
7. Use validation schemas for every API input.
8. Add tests for success, failure, authorization, and edge cases.
9. Do not silently change API contracts or database models; update documentation and tests.
10. Prefer small, reviewable changes over generating the entire system in one step.

## 3. Proposed implementation phases
### Phase 0 — Requirements and repository
- Confirm business assumptions.
- Finalize React build tool and deployment approach.
- Add root README, `.gitignore`, `.env.example`, and docs.
- Establish coding conventions and issue/branch workflow.

### Phase 1 — Project foundation
- Initialize frontend and backend independently.
- Add linting, formatting, environment validation, health endpoint, and CI.
- Configure MongoDB connection and error handling.
- Add API version prefix and consistent error format.

### Phase 2 — Identity and roles
- Registration, login, logout, password reset.
- Guest, owner, and admin role model.
- Authorization middleware and ownership tests.
- Admin bootstrap process that does not expose public admin registration.

### Phase 3 — Property management
- Owner profile and verification status.
- Property CRUD and moderation.
- Room types, rate plans, media upload, amenities, policies.
- Date-based inventory and owner calendar.

### Phase 4 — Guest discovery
- Search, filters, sorting, property detail, maps.
- Availability query and server-side price quote.
- Responsive accessible UI.

### Phase 5 — Booking and payments
- Inventory holds and expiry worker.
- Idempotent booking creation.
- Razorpay test-mode order creation and verification.
- Webhooks, reconciliation, confirmation, cancellation, and refunds.
- Concurrency and failure-path tests before expanding scope.

### Phase 6 — Operations and engagement
- Owner booking dashboard and analytics.
- Guest booking history, wishlist, reviews, notifications.
- Admin moderation, disputes, reports, commissions, and payouts.

### Phase 7 — Hardening and launch
- Security review, load tests, accessibility checks.
- Staging acceptance tests and restore drill.
- Policies, support operations, monitoring, rollback.
- Controlled production launch.

## 4. Suggested module structure
```text
backend/
  src/
    config/
    middleware/
    modules/
      auth/
      users/
      owners/
      properties/
      rooms/
      inventory/
      search/
      bookings/
      payments/
      reviews/
      support/
      admin/
    jobs/
    utils/
    app.js
    server.js
  tests/

frontend/
  src/
    app/
    routes/
    components/
    features/
      auth/
      search/
      properties/
      bookings/
      owner/
      admin/
    services/
    hooks/
    styles/
```
Adapt this structure only when there is a clear maintainability benefit.

## 5. AI task prompt template
> Read `README.md` and the relevant files in `docs/` before making changes. Implement only the requested feature. First summarize the requirements and files you intend to change. Follow existing project conventions. Enforce validation and authorization on the backend. Do not trust client-supplied price, role, inventory, or payment state. Add unit/integration tests for success, failure, and unauthorized access. Update API and database documentation if contracts change. Do not add secrets or unrelated dependencies. Report files changed, commands/tests run, results, and unresolved decisions.

## 6. Definition of done
A task is complete only when implementation, validation, authorization, tests, error states, documentation, and review are complete. Payment, inventory, refund, and admin features require additional security and concurrency review.

## 7. Decisions required from product owner
Confirm launch country, marketplace operating model, confirmation mode, revenue model, brand, cancellation policy, room allocation model, tax treatment, payout timing, maps provider, notification provider, hosting, and support process before production implementation.

## 7. Next development step: technical foundation (before feature coding)

1. Inspect the existing `frontend/`, `backend/`, and `assets/` directories and current Git status; preserve the existing ADIVKA repository and folder names.
2. Confirm the frontend build tool separately. Express is the backend server and is not a replacement for Vite/Webpack or another React build tool. The user's preference is to avoid Vite; propose Webpack as an option and obtain confirmation before scaffolding.
3. Create a minimal backend foundation: Express app, environment validation, health endpoint, centralized error handling, request logging, CORS/security middleware, and test setup.
4. Create a minimal React foundation with Guest/Owner/Admin route shells and shared design tokens; do not implement booking/payment until the state model and provider strategy are agreed.
5. Add MongoDB connection/configuration and initial models only after the API and data contracts are reviewed.
6. Implement authentication and role/resource authorization, then owner onboarding/property verification.
7. Implement property/room/rate/inventory management before guest booking.
8. Implement booking holds, both confirmation modes, payment verification/webhooks, commissions, refunds and owner settlement with integration tests before enabling real payments.

**India launch note:** INR is the launch currency assumption. Confirm GST/tax presentation, invoicing, owner KYC, payout process, cancellation/refund rules, and payment-provider account/compliance requirements with qualified advisors and providers before production. Do not hard-code tax rates or legal interpretations in application code.
