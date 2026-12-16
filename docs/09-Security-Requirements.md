# ADIVKA — Security and Privacy Requirements

**Document status:** Requirements baseline v1.1
**Business decisions:** Confirmed 2026-12-01
**Launch market:** India
**Architecture:** Next.js, NestJS, PostgreSQL, Prisma, Redis, and approved managed authentication/session provider

## Confirmed Business Decisions

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and administrator oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. Each property or applicable booking policy must define the confirmation mode, and the backend must enforce it.
- **Revenue model:** Commission on bookings. Commission rates and calculation bases must be configurable by authorized administrators and snapshotted on each booking. Owner subscription revenue is not part of the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

## 1. Security Objectives

ADIVKA must protect:

- Guest and owner accounts.
- Personal and business information.
- Property listings and owner resources.
- Booking and inventory integrity.
- Payment, refund, commission, and payout workflows.
- Owner verification documents.
- Administrator and support operations.
- Application infrastructure and external service credentials.

The security design must prevent unauthorized access, fraud, data leakage, privilege escalation, accidental modification, and abuse of marketplace workflows.

Security controls must be enforced on the server and must not depend exclusively on frontend validation or client-side restrictions.

## 2. Authentication and Authorization

### 2.1 Managed Authentication

- Use an approved managed authentication/session library compatible with the selected Next.js and NestJS architecture.
- Do not independently implement custom password hashing, authentication protocols, token issuance, refresh-token rotation, or session-management primitives for the MVP.
- Follow the selected provider's documented authentication and session security recommendations.
- Use secure session handling and revocation capabilities.
- Use secure, HttpOnly, appropriately configured SameSite cookies where supported by the architecture.
- Evaluate CSRF protection according to the selected session and cookie configuration.
- Protect authentication and account-recovery endpoints against abuse.
- Require verified contact information where applicable to the account workflow.
- Document provider responsibilities, integration boundaries, and session validation behavior.

If the selected authentication provider uses password hashes, JWTs, or refresh tokens internally, their implementation and configuration must follow that provider's supported security guidance. ADIVKA must not introduce a separate competing authentication mechanism without an approved architectural decision.

### 2.2 Authorization

Authorization must be enforced in the NestJS backend.

Supported application roles include:

- Guest
- Property owner
- Administrator
- Support staff
- Finance staff

Requirements:

- Apply role-based access control.
- Apply resource-level authorization in addition to role checks.
- Verify property ownership for every owner-specific operation.
- Verify booking ownership or authorized access before exposing booking details.
- Restrict owner operations to properties belonging to that owner.
- Prevent users from changing their own role or privilege level.
- Restrict sensitive administrative actions to explicitly authorized roles.
- Apply least privilege to support and finance personnel.
- Require stronger authentication or additional approval for privileged staff actions where feasible.
- Log sensitive permission and role changes.
- Never trust role, owner ID, user ID, or permission information supplied by an untrusted client without server-side verification.

### 2.3 Owner Verification and Property Publication

- Owners must complete the required verification process before publishing properties.
- Only approved owners may publish and manage eligible listings.
- Verification status must be checked on the server for publication and payout operations.
- Property approval and owner suspension must be auditable.
- Suspended or rejected owners must not bypass restrictions through direct API requests.
- Access to owner verification documents must be restricted to authorized personnel.

## 3. Application and API Security

### 3.1 Input Validation

- Validate and normalize all external input.
- Use shared Zod schemas where appropriate for request validation and data contracts.
- Use NestJS validation pipes for backend request validation.
- Apply allowlists for accepted fields and values.
- Validate query parameters, request bodies, path parameters, uploaded files, and webhook payloads.
- Reject malformed or unexpected input.
- Validate identifiers and ownership before accessing protected records.
- Do not assume frontend validation provides security.

### 3.2 API Security

- Use HTTPS for all production application and API communication.
- Configure CORS to explicitly approved origins.
- Use secure HTTP headers.
- Apply appropriate request size limits.
- Rate-limit authentication, account recovery, search abuse, booking creation, and sensitive operations.
- Apply stricter limits to administrative, payment, refund, and owner-verification endpoints.
- Prevent mass assignment by explicitly defining writable fields.
- Validate authorization on every protected API operation.
- Return only the minimum information required by the requesting user.
- Avoid exposing internal errors, stack traces, database details, or secrets through API responses.

### 3.3 Common Application Threats

The application must protect against:

- Cross-site scripting (XSS).
- Cross-site request forgery (CSRF), where applicable.
- SQL injection.
- Server-side request forgery (SSRF).
- Insecure direct object references (IDOR).
- Broken access control.
- Mass assignment.
- Authentication and session abuse.
- Unsafe redirects.
- Malicious file uploads.
- Denial-of-service and automated abuse.

Use parameterized database access through Prisma and avoid unsafe raw SQL. Any necessary raw database queries must use safe parameterization and be reviewed.

### 3.4 File Upload Security

- Validate permitted file types.
- Check MIME types and file signatures rather than trusting filenames or client-provided headers.
- Apply file size limits.
- Use controlled Cloudinary upload policies or another explicitly approved storage integration.
- Restrict access to private verification documents.
- Avoid publicly exposing sensitive document URLs.
- Use safe file naming and storage references.
- Prevent unauthorized file replacement and deletion.
- Apply malware scanning where appropriate and supported by the upload workflow.

### 3.5 Dependency and Frontend Security

- Keep Node.js, Next.js, NestJS, React, Prisma, and other dependencies on supported versions.
- Review security advisories and apply critical updates promptly.
- Use dependency vulnerability scanning.
- Avoid exposing server-only environment variables in frontend bundles.
- Review third-party scripts and packages before use.
- Apply appropriate Content Security Policy and other browser security headers.
- Protect privileged frontend routes while retaining backend authorization as the actual security boundary.

## 4. Booking and Inventory Security

Booking and inventory operations are security-critical financial and business workflows.

Requirements:

- Enforce booking confirmation rules on the backend.
- Never confirm a booking solely because a browser redirects to a success page.
- Validate inventory for all requested nights.
- Use PostgreSQL transactions and appropriate concurrency controls to prevent overselling.
- Validate booking ownership before viewing, changing, or cancelling a booking.
- Restrict owner approval and rejection actions to authorized owners of the associated property.
- Enforce approval deadlines server-side.
- Revalidate inventory before final confirmation where required.
- Protect booking state transitions against unauthorized or invalid changes.
- Use idempotent processing for retryable booking and payment operations.
- Record sensitive booking transitions in auditable events.

### Confirmation modes

**Instant confirmation:**

- Verify payment server-side.
- Validate inventory.
- Confirm only when all required conditions succeed.

**Owner approval:**

- Keep the booking in `PENDING_OWNER_APPROVAL` until an authorized owner approves or rejects it; payment order creation and collection occur only after approval.
- Enforce the approved response deadline once defined.
- After approval, revalidate inventory before creating a payment order; confirm only after server-side payment verification and inventory validation.
- Record rejection and timeout before payment as explicit audited outcomes; release any active hold under the approved inventory policy. No refund is due.
- The response deadline and inventory-retention policy remain unresolved business decisions and block implementation of this mode.

The confirmation mode and applicable booking terms must be preserved in the booking snapshot.

## 5. Payment, Refund, and Financial Security

### 5.1 Payment Provider Security

- Use the approved Razorpay integration for the India-first MVP, subject to production approval and provider requirements.
- Create payment orders through the backend.
- Keep provider credentials on the server.
- Verify payment signatures and provider responses using documented provider procedures.
- Verify webhook authenticity before processing events.
- Never trust browser redirects or client-provided payment status.
- Never store card numbers, CVV, banking credentials, or other prohibited payment credentials.
- Store only necessary payment identifiers and transaction metadata.
- Validate payment amount and currency against the associated booking.
- Reconcile provider transaction state with local records.

### 5.2 Webhook and Idempotency Security

- Verify webhook signatures.
- Deduplicate provider event identifiers.
- Use idempotency keys for payment and refund operations.
- Prevent duplicate payment confirmation and duplicate refunds.
- Track webhook processing outcomes.
- Handle provider retries safely.
- Reject malformed or unauthenticated events.
- Keep a traceable record of payment and refund state transitions.

### 5.3 Refund and Payout Authorization

- Restrict refund actions to authorized roles.
- Restrict owner payout operations to authorized finance workflows.
- Apply approval controls for sensitive or high-value financial operations according to the finalized policy.
- Validate refund amounts against the original payment and prior refunds.
- Preserve financial history.
- Use compensating adjustments rather than silently editing historical financial records.
- Keep commission rate, calculation basis, amount, currency, and applicable rule version snapshots immutable for existing bookings.
- Record administrative commission changes.

**Payout access and authorization:**

- Enforce separate permissions for payout creation, approval, execution, and adjustment.
- Only authorized finance personnel or explicitly authorized processes may perform administrative payout operations.
- Prevent users from approving or executing payouts unless they have the required permissions.
- Owners may access only payout records, payout items, and adjustments belonging to their own owner account.
- Verify ownership and authorization on every payout detail request; do not rely only on identifiers supplied by the client.
- Restrict payout adjustments to authorized finance workflows and require an auditable reason.
- Prevent unauthorized modification, deletion, or repeated execution of completed payouts.

**Financial processing and audit controls:**

- Use idempotency keys and transaction-safe processing to prevent duplicate payout execution.
- Enforce idempotent processing for payout creation and adjustment creation or application, preventing duplicate settlement records and duplicate financial adjustments.
- Validate payout amounts, currency, eligible booking allocations, and associated adjustments before execution.
- Record payout creation, approval, execution attempts, completion, failure, cancellation, and adjustment events in the audit history, where applicable.
- Protect provider references and sensitive financial processing information from unauthorized access.
- Reconcile payout outcomes against external provider records where applicable.
- Ensure failed payout processing can be recovered without creating duplicate transfers.
- Apply the finalized finance authorization, approval, tax, KYC, and compliance policies before production.

### 5.4 Financial Reconciliation

- Reconcile payment, refund, and payout records against provider records.
- Identify failed, duplicate, delayed, and mismatched transactions.
- Use traceable correction workflows.
- Restrict reconciliation data to authorized finance personnel.
- Maintain audit records for financial adjustments and administrative actions.

## 6. Secrets and Environment Security

The following must never be committed to Git:

- `.env` files containing real credentials.
- Database credentials.
- Razorpay API secrets and webhook secrets.
- Cloudinary API secrets.
- Authentication provider secrets.
- Email provider credentials.
- Private keys and certificates.
- Session or signing secrets.
- Production access tokens.

Requirements:

- Maintain `.env.example` with placeholder values only.
- Use separate credentials for development, testing, staging, and production.
- Use approved environment-variable or managed-secret storage.
- Restrict production secret access by role.
- Rotate credentials after suspected exposure.
- Never print secrets in application logs or CI/CD output.
- Restrict production database network access.
- Use database accounts with only the permissions required by each application component.
- Review GitHub Actions secrets and deployment permissions.

## 7. Database and Infrastructure Security

### 7.1 PostgreSQL and Prisma

- Use PostgreSQL as the authoritative source of application and financial data.
- Use Prisma for normal application data access.
- Avoid unsafe raw SQL.
- Apply foreign-key constraints and database-level integrity rules.
- Use least-privilege database accounts.
- Restrict production database network access.
- Encrypt database connections.
- Protect backups and database exports.
- Do not expose the database directly to public clients.
- Apply migrations through a controlled deployment process.
- Audit privileged database access.

### 7.2 Redis and Background Jobs

- Restrict Redis access to trusted application and worker services.
- Use authentication and appropriate network restrictions.
- Protect sensitive job payloads.
- Do not treat cached authorization or booking state as the authoritative source of truth.
- Ensure retryable jobs are idempotent.
- Prevent unauthorized job submission and execution.
- Avoid logging secrets contained in job payloads.

### 7.3 Deployment and Network Security

- Use HTTPS for public endpoints.
- Apply Cloudflare and hosting-platform security controls where configured.
- Restrict administrative access to deployment infrastructure.
- Keep development tools and database administration interfaces private.
- Separate development, staging, and production environments.
- Apply secure container and runtime configurations.
- Keep production dependencies and operating environments patched.
- Maintain backups and test recovery procedures.

## 8. Privacy and Personal Data Protection

### 8.1 Data Minimization

- Collect only information required for registration, booking, property management, verification, support, payment, and legal obligations.
- Avoid unnecessary sensitive personal information.
- Document the purpose for collecting each category of personal data.
- Restrict access according to operational requirements.
- Avoid duplicating personal information unnecessarily.

### 8.2 Access and Disclosure

- Restrict guest contact information to authorized booking and support workflows.
- Restrict owner verification documents to authorized verification personnel.
- Restrict payment and payout information to authorized finance workflows.
- Do not expose internal personal information through public property APIs.
- Apply access controls to reports and exports.
- Prevent sensitive information from appearing in public URLs, error messages, or analytics.

### 8.3 Retention and Deletion

- Define retention periods for accounts, bookings, payment records, verification documents, support cases, and audit records.
- Define account deactivation and deletion workflows.
- Respect applicable legal retention requirements.
- Ensure backups and archived records follow documented retention policies.
- Use anonymization or deletion where legally and operationally appropriate.
- Do not delete financial or booking records in a way that violates applicable retention obligations.

### 8.4 India-Specific Compliance

Before production launch, obtain appropriate legal and compliance review for applicable requirements relating to:

- Indian personal data protection and privacy.
- Consumer protection and marketplace obligations.
- GST and invoicing.
- Owner identity and business verification.
- Payment-provider and payment-related requirements.
- Owner payouts and financial records.
- Applicable record retention and incident reporting.

Do not treat this document as legal advice or as proof of regulatory compliance. Confirm applicable obligations with qualified professionals and the relevant providers.

## 9. Logging, Monitoring, and Audit

Record security-relevant events, including:

- Authentication and account security events.
- Privileged role and permission changes.
- Owner verification and suspension.
- Property publication and approval.
- Booking state transitions.
- Payment and refund actions.
- Commission rule changes.
- Payout creation and adjustments.
- Sensitive data access where appropriate.
- Administrative changes and security configuration changes.

Audit records should include:

- Actor identifier and actor type.
- Action performed.
- Resource type and identifier.
- Timestamp.
- Request or correlation ID.
- Reason or relevant context where appropriate.

Requirements:

- Do not log passwords, access tokens, session secrets, provider secrets, CVV, or unnecessary personal data.
- Restrict access to security logs.
- Protect audit records against unauthorized modification and deletion.
- Use structured logs.
- Monitor suspicious authentication, booking, payment, refund, and administrative activity.
- Configure error monitoring through Sentry or an approved equivalent.
- Define alert severity and escalation procedures.

## 10. Incident Response and Recovery

Before production, define:

1. Incident severity levels.
2. Incident ownership and escalation contacts.
3. Credential and secret rotation procedures.
4. Account suspension and access revocation procedures.
5. Evidence preservation and investigation procedures.
6. Database backup and recovery procedures.
7. Payment and booking reconciliation procedures.
8. Customer and stakeholder communication procedures.
9. Applicable legal and regulatory notification procedures.
10. Post-incident review and corrective action tracking.

Security incidents involving payments, personal information, owner verification documents, or booking integrity must receive priority handling.

## 11. Security Testing Requirements

Security testing must include:

| Test category | Required checks |
|---|---|
| Authentication | Session validation, revocation, account recovery, authentication abuse |
| Authorization | Role permissions, resource-level permissions, owner access restrictions |
| IDOR | Cross-user and cross-owner resource access attempts |
| API security | Input validation, CORS, headers, request limits, rate limits |
| Database security | Parameterization, foreign-key integrity, unsafe query checks |
| File uploads | MIME validation, signature checks, size restrictions, access restrictions |
| Payment security | Signature verification, amount validation, duplicate processing |
| Webhooks | Signature validation, replay, duplicate event delivery, retry behavior |
| Booking integrity | Concurrent booking attempts, inventory races, invalid transitions |
| Financial workflows | Unauthorized refunds, payout access, commission modifications |
| Secrets | Secret scanning, environment isolation, CI/CD exposure checks |
| Dependencies | Vulnerability scanning and dependency review |
| Privacy | Sensitive-data exposure, logging redaction, access restrictions |
| Recovery | Backup restoration and incident recovery exercises |

Include automated unit, integration, API, and end-to-end tests where appropriate.

## 12. Security Acceptance Criteria

The security baseline is ready for implementation when:

- Managed authentication and session handling are selected and integrated securely.
- Server-side authorization protects every privileged resource and operation.
- Owner ownership and verification restrictions are enforced.
- Guest booking data is protected against unauthorized access.
- Booking and inventory integrity are protected against concurrent operations.
- Payment and refund operations use verified provider data and idempotent processing.
- Secrets are not committed or exposed to frontend code.
- PostgreSQL, Prisma, Redis, and deployment infrastructure use appropriate access restrictions.
- Sensitive documents and personal data have documented access and retention controls.
- Audit events cover important administrative and financial actions.
- Security testing covers the listed threat categories.
- Incident response, backup, and recovery procedures are documented.
- India-specific legal and compliance obligations are reviewed before production.

**Final security principle:** ADIVKA must enforce security at the backend, database, provider-integration, and infrastructure layers. Frontend controls improve usability but never replace server-side authorization, payment verification, or transactional booking integrity.

## 13. Admin payment review and refund controls

- Every admin payment/refund route requires `AuthenticationGuard`, `RolesGuard`, `@RequireRoles(ADMIN)`, and a server-derived `@CurrentActor`; guest, owner, support and anonymous callers are denied.
- Request bodies are Zod-validated. Admin review and refund actions require a non-empty reason; refund submission also requires an `Idempotency-Key`.
- A review action fetches the payment from Razorpay and verifies its provider payment/order IDs, captured state, amount and currency. Booking confirmation still passes through the existing conditional inventory updates and active-hold/deadline checks.
- Refund balances are reserved while the database locks the Payment row. The reservation includes pending and processed refunds, preventing concurrent requests from exceeding verified captured funds.
- Outbound refund requests use a stable provider idempotency key and receipt derived from the persisted refund identity. A timeout does not release the reservation or start a new refund. Reconciliation looks up the same provider refund.
- Only an authenticated provider fetch or a signature-verified `refund.processed` webhook marks a refund processed. Refund webhooks use the existing raw-body HMAC check and unique provider event IDs; IDs, amount, currency and payment association are checked before state changes.
- Audit records retain actor, reason, payment/refund references and transitions. Provider secrets are not sent to the browser or written into audit metadata.
- Automated verification uses mocked Razorpay responses and test-only signatures. Production payment activation and live-money refund operations remain disabled pending separate provider and operational readiness review.
