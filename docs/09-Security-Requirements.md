# ADIVKA — Security and Privacy Requirements

**Document status:** Draft v0.1

## 1. Security objectives
Protect accounts, personal data, property-owner resources, booking integrity, and financial workflows against unauthorized access, fraud, data leakage, and accidental modification.

## 2. Authentication and authorization
- Hash passwords with bcrypt using an appropriate work factor or an approved alternative.
- Use short-lived access credentials and define secure refresh/session rotation and revocation.
- Prefer secure, HttpOnly, SameSite cookies where the architecture supports them; assess CSRF protections. If bearer tokens are used, document storage and XSS risk controls.
- Enforce role and resource-level authorization on the server.
- Check property ownership for every owner operation.
- Apply least privilege to admin/support/finance roles.
- Require stronger authentication for privileged staff where feasible.

## 3. Application security
- Validate and normalize all input using allowlists and schema validation.
- Use parameterized/ODM-safe database operations; prevent operator injection.
- Configure CORS to explicit trusted origins.
- Use secure HTTP headers.
- Rate-limit login, password reset, search abuse, booking creation, and sensitive endpoints.
- Prevent mass assignment by explicitly selecting writable fields.
- Protect against XSS, CSRF, SSRF, injection, insecure direct object references, and unsafe file uploads.
- Restrict uploads by MIME type, size, and file signature; use controlled Cloudinary upload policies.
- Keep dependencies patched and scan for known vulnerabilities.

## 4. Payment security
- Never store card numbers or CVV.
- Create orders and refunds from the backend.
- Verify provider signatures and webhooks.
- Deduplicate webhook events and use idempotency.
- Reconcile provider state with local records.
- Do not trust browser redirects or client-provided payment status.
- Restrict refund and payout actions by role and amount/approval policy.

## 5. Secrets and environments
- Never commit `.env`, private keys, database credentials, JWT secrets, Razorpay secrets, or Cloudinary secrets.
- Provide `.env.example` with placeholder values only.
- Use separate credentials for development, staging, and production.
- Rotate credentials after suspected exposure.
- Restrict production database network access and user privileges.

## 6. Privacy
- Collect only information required for booking, support, legal, and operational needs.
- Document purpose, access, retention, deletion, and backup behavior for personal data.
- Restrict access to owner verification documents and guest contact details.
- Redact sensitive values from logs and analytics.
- Provide appropriate privacy notices and user request workflows.
- Obtain legal review for applicable Indian privacy, consumer, tax, payment, and marketplace obligations before launch.

## 7. Audit and incident response
Record privileged changes, property approvals, booking state changes, payment/refund actions, commission changes, and account suspensions. Logs should include actor, action, resource, timestamp, request/correlation ID, and reason where relevant, without storing secrets.

Define incident severity, escalation contacts, credential rotation, evidence preservation, customer communication, and recovery procedures before production.

## 8. Security testing
Include authorization matrix tests, IDOR tests, rate-limit tests, webhook signature/replay tests, input validation tests, upload tests, dependency scanning, secret scanning, and concurrent booking/payment failure tests.
