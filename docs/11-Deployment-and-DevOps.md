# ADIVKA — Deployment and DevOps Plan

**Document status:** Requirements baseline v1.0 (business decisions confirmed 2026-12-01)

## Confirmed business decisions (2026-12-01)

These decisions supersede earlier draft assumptions:

- **Launch market:** India first. The initial product, operational workflows, currency, tax configuration, payment methods, support and compliance planning must be India-focused. International expansion is out of the initial launch scope.
- **Marketplace model:** Multi-owner marketplace. Independent property owners can register, undergo verification, and manage their own properties subject to ADIVKA policies and admin oversight.
- **Booking confirmation:** Both modes are supported. Each property (or its applicable rate/booking policy) must be configured as either instant confirmation or owner approval. The backend must enforce the selected mode.
- **Revenue model:** Commission on bookings. Commission rate and calculation basis must be configurable by an authorized admin and snapshotted on each booking. No owner subscription revenue is in the initial business model.
- **Brand:** ADIVKA is the confirmed product and marketplace brand.


## 1. Environments
Maintain separate local, test/CI, staging, and production environments. Each must have separate database credentials, payment credentials, image-storage configuration, and allowed frontend origins.

## 2. Repository layout
```text
ADIVKA/
├── README.md
├── .gitignore
├── .env.example
├── docs/
├── frontend/
├── backend/
└── assets/
```
A workspace/monorepo structure may be selected later. Keep frontend and backend dependencies and scripts clearly separated.

## 3. Configuration
Example backend variables (placeholder values only):
```env
NODE_ENV=development
PORT=5000
MONGODB_URI=
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLIENT_ORIGIN=http://localhost:3000
```
Never commit actual values. Validate required configuration at application startup and fail clearly when missing.

## 4. CI pipeline
On pull request and main-branch updates:
1. Install dependencies using lockfiles.
2. Run formatting/lint checks.
3. Run unit and integration tests.
4. Run build.
5. Run dependency and secret scanning.
6. Publish deployable artifacts only after required checks pass.

## 5. Deployment
- Build the React frontend using the selected build tool and deploy static assets to a suitable host/CDN.
- Deploy Express API to a Node-compatible host.
- Configure HTTPS, trusted origins, health checks, and secure environment variables.
- Use managed MongoDB Atlas with restricted network access, least-privilege credentials, backups, and monitoring.
- Configure Cloudinary upload restrictions and provider webhooks.
- Configure scheduled jobs/worker for hold expiry and reconciliation.

## 6. Operations
Monitor API latency/error rates, database availability, booking confirmation delay, payment failures, webhook processing, expired holds, refund exceptions, and notification failures. Use structured logs and correlation IDs.

## 7. Backup and recovery
Define recovery point objective (RPO), recovery time objective (RTO), backup retention, restore testing cadence, and incident ownership. A backup is not considered verified until restoration has been tested.

## 8. Release and rollback
Use versioned releases, documented database changes, backward-compatible migrations where possible, and a rollback plan. Avoid destructive schema changes in the same release that first deploys dependent code.

## 9. Launch checklist
- Production secrets configured.
- Payment provider live account and webhook configured and tested.
- Domain, HTTPS, CORS, and security headers verified.
- Database access restricted and backup verified.
- Monitoring and alerts enabled.
- Privacy/terms/cancellation policies reviewed.
- Support and refund escalation process staffed.
- Smoke tests and rollback procedure completed.
