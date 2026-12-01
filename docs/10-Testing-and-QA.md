# ADIVKA — Testing and Quality Assurance Plan

**Document status:** Draft v0.1

## 1. Quality goals
Verify that user workflows work correctly, permissions are enforced, inventory cannot be oversold, payment state is trustworthy, and failures are handled safely.

## 2. Test levels and tools
| Level | Suggested tools | Scope |
|---|---|---|
| Unit | Jest | Business rules, validators, price calculations, state transitions |
| API integration | Jest + Supertest | Express routes, auth, database behavior |
| UI component | React Testing Library | Forms, components, loading/error states |
| End-to-end | Select a browser automation tool | Guest, owner, and admin journeys |
| Manual/API | Postman | Exploratory checks and integration verification |
| Security | Dependency/secret scanners and targeted tests | Vulnerability and configuration checks |

## 3. Critical test scenarios
### Authentication
- Valid and invalid login.
- Duplicate registration.
- Password reset token expiry/reuse.
- Expired, revoked, or malformed credentials.
- Guest cannot access owner/admin endpoints.

### Authorization
- Owner A cannot read or edit Owner B's property.
- Guest cannot view another guest's booking.
- Support role cannot perform finance-only actions.
- Admin action creates an audit record.

### Search and pricing
- Check-out after check-in.
- Invalid occupancy and room counts.
- No inventory for one night in a multi-night stay.
- Price recalculated server-side when client values are tampered with.
- Correct taxes, discounts, rounding, and currency.

### Booking and payment
- Successful booking.
- Inventory exhausted between search and checkout.
- Concurrent attempts for the final unit.
- Duplicate booking submission with same idempotency key.
- Payment failure, delayed webhook, duplicate webhook, invalid signature.
- Payment success after hold expiry.
- Refund requested, failed, retried, partially completed, and reconciled.

### Owner/admin
- Property submission and moderation.
- Inventory and rate updates.
- Booking status permissions.
- Reports restricted to authorized scope.

## 4. Test data
Use synthetic guests, owners, properties, rooms, and payment-provider test credentials. Never use real customer payment data in development tests.

## 5. Environments
- Local: developer machine and test database.
- CI: isolated test database and mocked/sandbox integrations.
- Staging: production-like configuration with provider test mode.
- Production: monitored, restricted, backed up.

## 6. Release gates
- All critical tests pass.
- No unresolved critical/high security findings without formally approved mitigation.
- Booking concurrency tests demonstrate no overselling.
- Payment webhook and reconciliation tests pass.
- Database backup and recovery procedure is verified.
- Monitoring and alerting are active.
- Rollback procedure is documented.

## 7. Defect severity
- Critical: data exposure, unauthorized financial action, double booking, payment integrity failure.
- High: core booking or owner workflow unavailable.
- Medium: major feature defect with workaround.
- Low: cosmetic or minor usability issue.

## 8. Traceability
Map every requirement ID in the SRS to one or more test cases and record test result, build version, environment, and defect reference.
