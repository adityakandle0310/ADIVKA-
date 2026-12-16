# Razorpay Test Mode: Webhook and Checkout Verification

This procedure uses Razorpay Test Mode only. The API refuses non-test Razorpay key IDs. Never put a key or webhook secret in a ticket, terminal transcript, source file, frontend variable, or chat message.

## Local services

From the repository root, start PostgreSQL and Redis and prepare the local database:

```powershell
docker compose up -d
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

Keep `backend/.env` and `frontend/.env.local` if they already exist. In `backend/.env`, use your Razorpay **Test Mode** key ID and key secret, plus a webhook secret generated in the Razorpay Dashboard. Put the exact same webhook secret in the Dashboard endpoint configuration. Keep `RAZORPAY_CAPTURE_AUTHORIZED=false` unless the test specifically covers server-side capture of an authorization. The frontend only needs the public API URL in `frontend/.env.local`.

Start the API and web app in one terminal:

```powershell
pnpm dev
```

Start the inventory expiry worker in a second terminal:

```powershell
pnpm worker
```

## Create the temporary webhook endpoint

In a third terminal, start a Cloudflare Quick Tunnel:

```powershell
cloudflared tunnel --url http://localhost:4000
```

Copy the currently printed HTTPS URL. Quick Tunnel URLs change when the tunnel restarts. In the Razorpay Dashboard, switch to **Test Mode**, open **Account & Settings → Webhooks**, and configure:

```text
<current-quick-tunnel-url>/api/v1/webhooks/razorpay
```

Enter the same private webhook secret configured in `backend/.env`. Subscribe to these events:

- `payment.failed`
- `payment.authorized`
- `payment.captured`
- `order.paid`

Save the endpoint and verify it is enabled. Do not add the temporary URL to the repository.

## Test a failed payment attempt

1. Open the app, choose the seeded guest identity, and start a **new** booking with available dates. Do not reuse a cancelled booking.
2. Complete a Test Mode payment attempt using a failure method documented in your current Razorpay Test Mode Dashboard/docs. This guide does not prescribe card details or provider responses.
3. Watch the browser network panel and API log. Checkout's `payment.failed` callback sends the provider payment ID to `POST /api/v1/payments/bookings/:bookingId/reconcile`. The backend fetches the current payment from Razorpay, verifies its order and amount/currency, then saves the verified status. The browser's failure message is not used as payment proof.
4. Watch Cloudflare logs independently. Razorpay documents that `payment.failed` is not triggered when a payment fails during its initial authorization. Therefore a failure-state update in the application does not prove a webhook arrived. See [Razorpay payment webhook events](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/payments/).
5. If a `payment.failed` webhook does arrive, confirm the API request log shows `POST /api/v1/webhooks/razorpay` and a successful response. A signed-payload automated test is not external-delivery evidence.
6. Check the booking in My stays. A failed attempt stays unconfirmed and retains the existing hold until it is cancelled or expires. A retry reuses the same booking and Razorpay order while that hold remains active. A provider capture after cancellation or hold expiry is sent to payment review and never silently confirms the booking.

## Test a successful captured payment

1. Start another fresh booking with available dates.
2. Complete a successful Razorpay Test Mode payment using the payment method instructions currently shown by Razorpay.
3. The checkout success callback sends the order ID, payment ID, and checkout signature to `POST /api/v1/payments/verify`. The API validates the signature, fetches the provider payment, checks the order, amount, and currency, and confirms the booking only when its inventory hold is still valid.
4. In the tunnel logs, confirm whether Razorpay sent `payment.captured` and/or `order.paid`. In the API logs, confirm whether a webhook POST was received. Checkout verification and webhook delivery are separate requests; either may complete first.
5. Inspect the database using Prisma Studio (`pnpm --filter @adivka/api exec prisma studio`) or a read-only SQL client. Check `payments.status`, `bookings.status`, the corresponding `payment_webhook_events` row (when a webhook arrived), and `booking_status_history`. A confirmed instant booking should have a captured payment and a consumed inventory hold.

## Database concurrency test isolation

The booking integration tests can change inventory and create/delete records. The repository guards them to `adivka_test`; set `DATABASE_URL` explicitly to that isolated database before `RUN_DB_INTEGRATION=true`. Never point these tests at the development or production database. Apply forward migrations and seed only the isolated test database before running them.

## What automated tests prove

The backend unit tests sign exact raw JSON bytes with a test-only HMAC secret and exercise accepted/rejected signatures, duplicate events, order/payment state changes, retry after transaction failure, amount mismatch, and late capture. Frontend tests verify that the failure callback helper posts a payment ID to the authenticated reconciliation API and surfaces API errors. These tests do not contact Razorpay, Cloudinary, PostgreSQL, or Redis. Confirm real delivery only by observing an actual Dashboard event delivery, tunnel request, and corresponding API request log.

## Current limitations

- Only Test Mode keys are accepted; production payment processing is intentionally unavailable.
- Owner-approval requests hold inventory for two hours without creating a payment order. Approval creates the payment record and opens a 15-minute window; the Razorpay order is created when the guest starts checkout. A verified capture is required to confirm. Paid-booking cancellation, automatic refunds, and production reconciliation operations remain gated on their business and provider decisions.
- A payment failure can leave its booking pending until a guest cancels it or the hold-expiry worker releases the hold.
- `order_id`-less provider failures are reconciled only when the provider confirms the payment is among attempts for the booking's server-created order. Unmatched events are recorded as ignored for manual reconciliation.
- Local success/failure of API callbacks does not establish that Razorpay delivered a webhook.

## Admin payment review and refund verification

The admin operations page exposes the payment-review queue, payment/booking/provider details, reasoned provider reconciliation, refund history, and idempotent full/partial refund submission. If a captured payment arrives after its original hold expires, provider reconciliation keeps the booking in `PAYMENT_REVIEW_REQUIRED`; it never recreates inventory. A refund remains `SUBMITTED` until a separate provider fetch or signed `refund.processed` event confirms it. The refund webhook events configured for this feature are `refund.created`, `refund.processed`, and `refund.failed`.

The automated refund suite uses mocked Razorpay SDK responses for provider acceptance, status fetches, timeouts, amount mismatches, and signed webhook payloads. It does not send requests to Razorpay or move money. No live or Test Mode refund request was made during the current implementation session. Production activation requires separate operational review, approved cancellation/refund policy, provider readiness, and staging verification.
