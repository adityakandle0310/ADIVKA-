# ADIVKA — Deployment and DevOps Plan

**Document status:** Requirements baseline v1.0
**Last updated:** 2026-12-01
**Launch market:** India
**Architecture:** Modular monolith

## Confirmed Business Decisions

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. Initial currency, tax configuration, payment methods, support, and compliance planning must be India-focused. International expansion is outside the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and administrator oversight.
- **Booking confirmation:** Both instant confirmation and owner approval are supported. The backend must enforce the applicable property or booking-policy configuration.
- **Revenue model:** Commission on bookings. Authorized administrators can configure commission rates and calculation bases. The applicable commission terms must be snapshotted on each booking. Owner subscription revenue is outside the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.

---

## 1. Purpose and DevOps Objectives

This document defines the deployment, infrastructure, configuration, automation, monitoring, backup, recovery, and release-management requirements for ADIVKA.

The DevOps approach must:

1. Support reliable development, testing, staging, and production environments.
2. Keep infrastructure and application configuration consistent.
3. Protect user, owner, booking, payment, and financial data.
4. Support safe deployment of the Next.js frontend, NestJS API, and background workers.
5. Prevent deployments from introducing booking, payment, or inventory inconsistencies.
6. Provide monitoring and recovery procedures for production operations.
7. Keep the initial system operationally simple and cost-conscious.

The initial system will use a **modular monolith**. Microservices and Kubernetes are not required for the initial launch.

## 2. Approved Technology Stack

All deployment and infrastructure decisions must follow `design/technology.md`.

| Area | Approved technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Backend | NestJS REST API |
| API documentation | OpenAPI/Swagger |
| Validation | Zod shared schemas and NestJS validation pipes |
| Primary database | PostgreSQL 16+ |
| ORM and migrations | Prisma |
| Cache and queue infrastructure | Redis 7+ |
| Background jobs | BullMQ |
| Image storage | Cloudinary |
| Payment gateway | Razorpay |
| Authentication | Managed authentication/session library |
| Email | Transactional email provider such as Resend |
| Edge and DNS | Cloudflare |
| Error monitoring | Sentry |
| Logging | Structured application logs |
| Testing | Jest or Vitest, Supertest, Playwright |
| CI/CD | GitHub Actions |
| Local infrastructure | Docker Compose |
| Package management | pnpm |
| Runtime | Node.js 22 LTS or a newer supported LTS |

### 2.1 Hosting approach

The initial hosting approach should use:

- Vercel or another managed Next.js hosting platform for the frontend.
- Managed Node.js containers for the NestJS API.
- A managed container or process for BullMQ background workers.
- Managed PostgreSQL for persistent application data.
- Managed Redis for caching and job queues.
- Cloudinary for property images and other approved media.
- Cloudflare for DNS and appropriate edge security services.

The final hosting provider and deployment regions must be selected based on availability, cost, security, operational support, and applicable India-related data and compliance requirements.

Do not introduce Kubernetes or a microservices architecture solely for deployment convenience.

## 3. Deployment Environments

ADIVKA must maintain separate environments.

| Environment | Purpose | Data and credentials |
|---|---|---|
| Local | Developer machines | Local development data and test credentials |
| Test/CI | Automated checks | Disposable test database and provider test credentials |
| Staging | Pre-production validation | Separate staging data and test payment configuration |
| Production | Live marketplace | Restricted production credentials and real customer data |

### 3.1 Environment isolation

Each environment must have separate:

- PostgreSQL database and credentials.
- Redis instance or isolated Redis configuration.
- Razorpay credentials and webhook secrets.
- Cloudinary configuration where separation is supported.
- Authentication provider configuration.
- Email provider credentials and sending configuration.
- Frontend origins and API URLs.
- Sentry project or environment configuration.
- Application secrets and encryption configuration.

Production data must not be copied into local, test, or staging environments without an approved, secure, and appropriately anonymized process.

### 3.2 Local development

Docker Compose should provide the local infrastructure needed by developers, including:

- PostgreSQL.
- Redis.
- Any additional local infrastructure explicitly required by the application.

The Next.js frontend and NestJS application should run using their documented development scripts and the configured pnpm workspace.

A developer must be able to follow the repository setup documentation to install dependencies, configure local environment variables, start infrastructure, apply database migrations, and run the application.

## 4. Repository and Build Management

The repository must preserve a clear separation between frontend, backend, shared validation/contracts, infrastructure configuration, and documentation.

The final workspace layout must follow the actual approved repository structure rather than creating duplicate or conflicting application directories.

Deployment configuration must include:

- Lockfiles and reproducible dependency installation.
- Documented build and test commands.
- Environment variable examples containing placeholders only.
- Dockerfiles for containerized services where required.
- Docker Compose configuration for local infrastructure.
- GitHub Actions workflow definitions.
- Database migration instructions.
- Deployment and rollback documentation.

### 4.1 Build consistency

- Use pnpm and the committed lockfile for dependency installation.
- Use supported Node.js LTS versions consistently across development and CI.
- Run production builds in CI before deployment.
- Avoid relying on developer-specific machine configuration.
- Pin or constrain important tooling versions.
- Do not store generated build output, credentials, or local environment files in Git.

## 5. Environment Configuration and Secrets

All configuration must be supplied through environment variables or the approved hosting platform's secret-management facilities.

Example configuration names:

```env
NODE_ENV=development

WEB_ORIGIN=http://localhost:3000
API_PORT=4000
API_BASE_URL=http://localhost:4000

DATABASE_URL=
REDIS_URL=

AUTH_SECRET=
AUTH_PROVIDER_URL=

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

EMAIL_PROVIDER_API_KEY=

SENTRY_DSN=
```

These are configuration examples only. Actual variable names must match the implemented services and their documented configuration schemas.

### 5.1 Configuration requirements

1. Never commit real secrets, tokens, passwords, private keys, or production connection strings.
2. Maintain a sanitized `.env.example` file.
3. Validate required configuration at application startup.
4. Fail clearly when mandatory configuration is missing or invalid.
5. Keep development, staging, and production credentials separate.
6. Restrict access to production secrets to authorized personnel and deployment processes.
7. Rotate credentials when exposure is suspected or access is no longer required.
8. Do not expose backend secrets through Next.js public environment variables.
9. Redact credentials, payment details, and personal information from application logs.
10. Document secret ownership and rotation procedures.

## 6. Database and Infrastructure Deployment

### 6.1 PostgreSQL

PostgreSQL is the authoritative persistent database.

Production deployment must provide:

- Managed PostgreSQL hosting.
- Encrypted connections.
- Restricted network access.
- Least-privilege database accounts.
- Automated backups.
- Database availability monitoring.
- Connection and resource monitoring.
- Documented restoration procedures.

Prisma must manage schema access and database migrations.

Production schema changes must be reviewed and tested against a representative staging environment before deployment.

### 6.2 Redis and BullMQ

Redis supports caching and background job processing.

BullMQ workers may process tasks such as:

- Booking hold expiration.
- Payment and webhook reconciliation.
- Notification delivery.
- Refund processing tasks.
- Owner payout execution through the configured payout provider, after required authorization and approval.
- Payout status reconciliation against external provider records.
- Scheduled operational tasks.
- Other explicitly approved asynchronous workflows.

Queue configuration must define retry limits, backoff policies, job timeouts, failure handling, and monitoring.

Failed jobs must be observable and recoverable. Retrying a job must not create duplicate payments, refunds, bookings, or financial records.

Payout jobs must use idempotent processing, transaction-safe financial allocation, and controlled retries so that repeated execution cannot create duplicate owner transfers.

Redis must not become the only persistent source of truth for bookings, payments, or commission records.

### 6.3 Infrastructure isolation

Production infrastructure must be protected from unauthorized public access.

Administrative access should use approved secure access mechanisms. Database and Redis endpoints should not be exposed publicly unless explicitly required and appropriately protected.

## 7. Continuous Integration and Delivery

GitHub Actions will be used for CI/CD automation.

### 7.1 Pull request checks

Every pull request must run the relevant checks before approval and merge:

1. Install dependencies using the committed pnpm lockfile.
2. Run formatting checks.
3. Run linting and static analysis.
4. Run TypeScript type checks.
5. Run unit tests.
6. Run integration and API tests.
7. Run database-related tests using an isolated PostgreSQL environment.
8. Run frontend component tests where applicable.
9. Run production builds.
10. Run dependency and vulnerability scanning.
11. Run secret scanning.
12. Report failures clearly.

Required checks must pass before changes are merged into the protected main branch.

### 7.2 Deployment pipeline

The deployment process should:

1. Identify the approved commit and release version.
2. Verify that required CI checks passed.
3. Build the required application artifacts.
4. Deploy the backend and worker changes using the documented release procedure.
5. Apply reviewed, backward-compatible Prisma migrations.
6. Deploy the compatible frontend release.
7. Run health checks and smoke tests.
8. Verify critical booking and payment workflows in the appropriate environment.
9. Monitor errors and operational metrics after deployment.

The exact deployment order must account for frontend and backend compatibility.

### 7.3 Release approval

Production deployment must require authorization from the designated release owner.

Staging validation must be completed before production release.

A failed CI pipeline must not publish an approved production release.

## 8. Application Deployment

### 8.1 Next.js frontend

The frontend must be built and deployed using a managed Next.js-compatible hosting platform.

Deployment requirements:

- HTTPS enabled.
- Correct production API endpoint configured.
- Public environment variables limited to non-secret values.
- Appropriate caching and security headers.
- Production domain and DNS configured.
- Error monitoring enabled.
- Frontend and backend origins explicitly configured.

### 8.2 NestJS API

The NestJS API must be deployed to a managed Node.js container environment.

Deployment requirements:

- Supported Node.js LTS runtime.
- Validated environment configuration.
- HTTPS through the approved hosting and edge configuration.
- Restricted CORS origins.
- Health and readiness endpoints.
- Structured logs and request correlation IDs.
- Sentry integration.
- Secure database and Redis connectivity.
- Graceful shutdown and connection cleanup.

### 8.3 Background workers

BullMQ workers must run as separately managed processes or containers using the same approved backend codebase and shared business rules.

Worker deployment must provide:

- Secure Redis connectivity.
- Graceful shutdown.
- Job retry and failure handling.
- Job-level logging and monitoring.
- Safe handling of repeated jobs.
- Monitoring for stalled and failed jobs.

Workers must not independently bypass booking, payment, refund, or commission business rules.

### 8.4 Cloudinary and external providers

Cloudinary must be configured with appropriate upload restrictions, file validation, access controls, and permitted resource types.

Razorpay must use separate test and production credentials. Production webhook endpoints must be protected and verified using the provider's signature verification mechanism.

Transactional email must use the configured provider with suitable sender-domain authentication and delivery monitoring.

## 9. Booking and Payment Deployment Safety

Deployment must preserve the correctness of ADIVKA's critical business workflows.

### 9.1 Booking confirmation

- A frontend redirect or browser payment callback must never be treated as sufficient proof of payment.
- Instant bookings may be confirmed only after trusted server-side payment verification and successful inventory validation.
- Owner-approval bookings remain `PENDING_OWNER_APPROVAL` without a payment record/order while the two-hour inventory hold is active.
- Approval must be an authorized transactional decision before the cutoff; it creates the payment record and extends the hold for 15 minutes. The Razorpay order is created server-side when the guest starts checkout.
- Rejection or owner timeout releases inventory; payment timeout expires booking/payment and releases the hold exactly once.
- Confirm only after server-side payment verification and inventory validation. Late provider events and failed inventory checks go to payment review.

### 9.2 Payment and webhook processing

- Verify payment results using trusted server-side provider information.
- Verify Razorpay webhook signatures.
- Use idempotency controls for payment and refund operations.
- Persist webhook event processing status.
- Handle duplicate and out-of-order webhook events safely.
- Provide reconciliation for missed or delayed provider events.
- Monitor payment failures and refund exceptions.

### 9.3 Commission consistency

The commission rate, calculation basis, and calculated commission amount applicable to a booking must remain snapshotted.

A deployment or configuration update must never silently recalculate historical booking commissions using newer commission rules.

### 9.4 Release verification

Production releases that change booking, inventory, payment, refund, or commission behavior must receive targeted regression testing before deployment.

## 10. Monitoring, Logging, and Alerting

ADIVKA must use Sentry and structured application logs to monitor production behavior.

Logs should include appropriate timestamps, severity levels, service identifiers, and correlation or request IDs.

Sensitive information must be excluded or redacted.

### 10.1 Application monitoring

Monitor:

- Frontend and API availability.
- API latency and error rates.
- Authentication and authorization failures.
- Database connectivity and query performance.
- Redis connectivity and resource usage.
- Worker availability and queue backlog.
- Failed and stalled background jobs.
- External provider availability.

### 10.2 Marketplace monitoring

Monitor:

- Booking creation and confirmation failures.
- Booking hold expiration.
- Inventory conflicts and overselling indicators.
- Owner approval delays and timeouts.
- Payment success and failure rates.
- Webhook verification and processing failures.
- Refund exceptions and reconciliation discrepancies.
- Commission calculation and settlement exceptions.
- Notification delivery failures.
- Owner verification and property publishing issues.

### 10.3 Alerting

Alerts must be configured for critical service outages, unusual error rates, payment-processing failures, queue backlogs, database problems, and unresolved financial reconciliation issues.

Each critical alert must have an assigned operational owner and a documented response procedure.

## 11. Backup and Disaster Recovery

### 11.1 Backup requirements

Production PostgreSQL backups must be automated and protected.

Define:

- Backup frequency.
- Retention duration.
- Recovery Point Objective (RPO).
- Recovery Time Objective (RTO).
- Backup encryption and access restrictions.
- Backup ownership.
- Restoration procedure.

The final RPO and RTO targets must be approved before production launch.

### 11.2 Restoration testing

A backup is not considered verified until restoration has been tested successfully.

Restoration testing must:

1. Select a valid backup.
2. Restore it into an isolated recovery environment.
3. Verify database integrity.
4. Verify important application records.
5. Test application connectivity.
6. Document the restoration time and any issues.

The restore-testing cadence must be documented and followed.

### 11.3 Recovery planning

Disaster recovery documentation must identify:

- Responsible incident owners.
- Database recovery steps.
- Application redeployment steps.
- Secret and credential recovery procedures.
- External provider dependencies.
- Communication and escalation procedures.
- Post-recovery validation.

Financial records, booking state, payment state, and audit events must be reconciled after recovery before normal operations resume.

## 12. Release Management and Rollback

Every production release must have:

- A traceable commit or release identifier.
- Documented changes.
- Successful CI results.
- Staging validation.
- Deployment approval.
- A rollback or forward-fix plan.
- Post-deployment verification.

### 12.1 Database migration safety

Database migrations must be reviewed and tested before production execution.

Prefer backward-compatible changes:

1. Add new schema structures without breaking existing application code.
2. Deploy code that supports the old and new structures where necessary.
3. Backfill data through controlled and observable processes.
4. Verify data integrity.
5. Remove obsolete structures only in a later approved release.

Avoid destructive schema changes in the same release that first deploys code depending on the new schema.

### 12.2 Application rollback

The rollback procedure must cover:

- Reverting to a previously approved application release.
- Restoring compatible frontend and backend versions.
- Assessing whether database changes are backward-compatible.
- Disabling or pausing affected background jobs where safe.
- Monitoring booking and payment integrity.
- Reconciling external provider transactions.

Do not blindly reverse a database migration or delete financial records during rollback.

If a schema migration cannot safely be reversed, use a documented forward-fix or recovery procedure.

## 13. Security and Compliance Operations

Production operations must follow the security requirements in `docs/09-Security-Requirements.md`.

Operational controls include:

- Restricted production access.
- Least-privilege infrastructure permissions.
- Secure secret storage and rotation.
- HTTPS and appropriate security headers.
- Database and Redis network restrictions.
- Dependency and container image vulnerability checks where applicable.
- Regular review of access permissions.
- Audit logging for sensitive administrative actions.
- Incident detection, escalation, and response.

India-specific operational and regulatory requirements must be reviewed before launch, including applicable privacy obligations, GST and invoicing requirements, owner KYC, payment-provider requirements, refunds, and marketplace payout obligations.

Do not assume that hosting a service in a particular region alone establishes regulatory compliance.

## 14. Production Launch Checklist

### Infrastructure and configuration

- [ ] Production hosting providers approved.
- [ ] Production environment variables configured securely.
- [ ] PostgreSQL deployed with restricted access.
- [ ] Redis deployed with restricted access.
- [ ] Cloudinary configured and upload restrictions verified.
- [ ] DNS, HTTPS, and Cloudflare configuration verified.
- [ ] Frontend, API, and worker health checks working.

### Application and CI/CD

- [ ] Required GitHub Actions checks passing.
- [ ] Production builds verified.
- [ ] Prisma migrations reviewed and tested.
- [ ] Staging deployment completed successfully.
- [ ] Production deployment approval process established.
- [ ] Rollback procedure documented and tested.

### Booking and payments

- [ ] Razorpay production account and credentials approved.
- [ ] Webhook signatures and endpoint behavior tested.
- [ ] Instant booking confirmation tested.
- [ ] Owner-approval booking workflow tested.
- [ ] Inventory conflict and hold-expiration handling tested.
- [ ] Duplicate webhook and idempotency behavior tested.
- [ ] Refund and reconciliation workflows tested.
- [ ] Commission snapshot behavior verified.

### Monitoring and recovery

- [ ] Sentry and structured logging enabled.
- [ ] Critical alerts configured.
- [ ] Worker and queue monitoring enabled.
- [ ] Database backup configured.
- [ ] Database restoration tested.
- [ ] RPO and RTO targets approved.
- [ ] Incident ownership and escalation documented.

### Business and compliance readiness

- [ ] Privacy policy and terms reviewed.
- [ ] Cancellation and refund policies approved.
- [ ] India-specific tax and invoicing requirements reviewed.
- [ ] Owner verification process operational; applicable KYC requirements reviewed and any required Phase 2 document workflow approved and deployed.
- [ ] Payout and settlement requirements validated.
- [ ] Support and refund escalation process staffed.
- [ ] Production smoke tests completed.

## 15. Open Decisions

The following decisions must be resolved before production launch:

1. Final frontend, API, worker, PostgreSQL, and Redis hosting providers.
2. Hosting region and applicable data-residency requirements.
3. Production RPO, RTO, and backup-retention targets.
4. Production monitoring and alerting thresholds.
5. Razorpay production approval and payment authorization/capture strategy.
6. India-specific GST, invoicing, KYC, payout, and marketplace compliance requirements.
7. Production email provider and sending-domain configuration.
8. Incident response ownership and support escalation arrangements.
9. Final production deployment approval and rollback responsibilities.

### Read-only staging smoke check

After an environment has been deployed, set `STAGING_API_URL` to its API base ending in `/api/v1` and `STAGING_WEB_URL` to its web origin, then run `pnpm staging:smoke`. The script performs GET requests to API liveness, API readiness, and the web homepage, and exits nonzero if any endpoint is unhealthy. It does not create records, run migrations, or provision infrastructure. The repository does not currently identify or provision a staging host.

## 16. Definition of Done

The deployment and DevOps setup is considered ready for production when:

- All environments are isolated and documented.
- The approved technology stack is used consistently.
- Secrets are protected and configuration is validated.
- GitHub Actions runs the required quality and security checks.
- Frontend, API, and worker deployment procedures are documented.
- PostgreSQL and Redis are secured and monitored.
- Database migrations have a safe deployment strategy.
- Booking and payment workflows have passed release verification.
- Backups have been restored successfully in a test.
- Monitoring, alerts, incident ownership, and rollback procedures are operational.
- India-focused compliance and production-readiness decisions have been reviewed and approved.

**This document must remain aligned with `design/technology.md`, `design/architecture.md`, `design/implementation_plan.md`, `docs/05-System-Architecture.md`, `docs/08-Booking-Payment-Workflow.md`, and `docs/09-Security-Requirements.md`.**
