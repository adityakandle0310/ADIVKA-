# Authentication and transactional email integration

**Date:** 2026-12-13  
**Scope:** Phase 1 account authentication and transactional email adapter

## Decision

- Keep NestJS authoritative for API identity, role checks, and resource authorization.
- Use `express-session` with the maintained `connect-redis` store and a dedicated Redis client. Do not create a second frontend authentication system.
- Store only session identifiers in signed HttpOnly cookies. Store authenticated user ID, auth version, and CSRF token server-side in Redis. Session regeneration on login and the user auth-version check on each protected request provide fixation protection and revocation.
- Use Node.js Argon2id for account password hashes. The runtime is pinned to Node 24.x in the root package engine requirement.
- Integrate Resend behind `EmailDeliveryService` for verification and recovery mail. Production startup requires `RESEND_API_KEY` and `EMAIL_FROM`; no message is sent until both are configured.
- Keep phone verification behind an optional Twilio adapter. `SMS_PROVIDER=none` is the default until the SMS provider and credentials are approved.

## Security properties

- Email verification, recovery, and phone challenge credentials are stored as SHA-256 hashes, expire, and are consumed once.
- Recovery responses do not reveal whether an email exists. Successful password recovery increments `authVersion`, invalidating existing sessions.
- Production cookies are HttpOnly and Secure, SameSite is configurable, CSRF requests require the configured web origin and session token, and production startup requires a non-default session secret and Redis URL.
- Development identity headers remain available only outside production when `DEV_AUTH_ENABLED=true`.

## Operational limits

- No Resend or Twilio credentials were available or used during implementation. Email and SMS delivery to real recipients remains unverified.
- PostgreSQL and Redis were not running locally, so the migration and Redis-backed session store have not been exercised against live local services.
- The provider adapters and validation are in-repository; account creation at either external provider is outside this change.
