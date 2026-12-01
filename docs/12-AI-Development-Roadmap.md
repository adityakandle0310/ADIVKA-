# ADIVKA — AI Coding-Agent Instructions and Development Roadmap

**Document status:** Draft v0.1  
**Audience:** Developers and AI coding assistants working in this repository.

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
