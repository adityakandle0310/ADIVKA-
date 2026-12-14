import type { Request, Response, NextFunction } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";

import { PaymentsController, RazorpayWebhookController } from "./payments.controller.js";
import { PaymentsService } from "./payments.service.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PrismaService } from "../prisma/prisma.service.js";

const guestId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";
const bookingId = "33333333-3333-4333-8333-333333333333";

const webOrigin = "http://127.0.0.1:3000";
const csrfToken = "test-csrf-token-for-payment-http-tests";

vi.mock("../config/env.js", () => ({
  env: {
    NODE_ENV: "test",
    DEV_AUTH_ENABLED: false,
    WEB_ORIGIN: "http://127.0.0.1:3000",
  },
}));

const guestAccount = {
  id: guestId,
  role: "GUEST",
  ownerProfile: null,
  authVersion: 1,
  isActive: true,
  emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
};

const ownerAccount = {
  id: ownerId,
  role: "OWNER",
  ownerProfile: { id: "owner-profile-001" },
  authVersion: 1,
  isActive: true,
  emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("Payment HTTP security and endpoints", () => {
  let app: INestApplication;

  const findUnique = vi.fn();

  const createTestOrder = vi.fn();
  const verifyCheckout = vi.fn();
  const reconcilePaymentAttempt = vi.fn();
  const receiveWebhook = vi.fn();

  const payments = {
    createTestOrder,
    verifyCheckout,
    reconcilePaymentAttempt,
    receiveWebhook,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PaymentsController, RazorpayWebhookController],
      providers: [
        AuthenticationGuard,
        RolesGuard,
        { provide: PaymentsService, useValue: payments },
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique },
          },
        },
      ],
    }).compile();

    app = module.createNestApplication({ rawBody: true });

    app.use((req: Request, _res: Response, next: NextFunction) => {
      const userId = req.header("x-test-user-id");

      Object.assign(req, {
        session: {
          ...(userId ? { userId, authVersion: 1 } : {}),
          csrfToken,
        },
      });

      next();
    });

    app.useGlobalGuards(new CsrfGuard());
    app.setGlobalPrefix("api/v1");

    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();

    findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
      if (where.id === guestId) return guestAccount;
      if (where.id === ownerId) return ownerAccount;
      return null;
    });

    createTestOrder.mockResolvedValue({
      orderId: "order_test_12345",
      amount: 10000,
      currency: "INR",
      keyId: "rzp_test_mock",
      testMode: true,
    });

    verifyCheckout.mockResolvedValue({
      verified: true,
      paymentStatus: "captured",
      bookingStatus: "CONFIRMED",
    });

    reconcilePaymentAttempt.mockResolvedValue({
      verified: true,
      paymentStatus: "captured",
      bookingStatus: "CONFIRMED",
    });

    receiveWebhook.mockResolvedValue({ received: true });
  });

  afterAll(async () => {
    await app.close();
  });

  function authenticatedHeaders(userId = guestId) {
    return {
      Origin: webOrigin,
      "x-csrf-token": csrfToken,
      "x-test-user-id": userId,
    };
  }

  it("rejects payment requests without an authenticated session", async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/payments/bookings/${bookingId}/order`)
      .set("Origin", webOrigin)
      .set("x-csrf-token", csrfToken)
      .expect(401);

    expect(createTestOrder).not.toHaveBeenCalled();
  });

  it("rejects payment requests from an owner account", async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/payments/bookings/${bookingId}/order`)
      .set(authenticatedHeaders(ownerId))
      .expect(403);

    expect(createTestOrder).not.toHaveBeenCalled();
  });

  it("allows an authenticated guest to create a payment order", async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/payments/bookings/${bookingId}/order`)
      .set(authenticatedHeaders())
      .expect(201);

    expect(response.body).toMatchObject({
      orderId: "order_test_12345",
      currency: "INR",
      testMode: true,
    });

    expect(createTestOrder).toHaveBeenCalledWith(
      {
        id: guestId,
        role: "GUEST",
        ownerProfileId: null,
      },
      bookingId,
    );
  });

  it("rejects payment requests without a valid CSRF token", async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/payments/bookings/${bookingId}/order`)
      .set("Origin", webOrigin)
      .set("x-test-user-id", guestId)
      .expect(403);

    expect(createTestOrder).not.toHaveBeenCalled();
  });

  it("rejects invalid checkout verification payloads", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/payments/verify")
      .set(authenticatedHeaders())
      .send({
        bookingId,
        razorpay_order_id: "short",
        razorpay_payment_id: "short",
        razorpay_signature: "invalid",
      })
      .expect(400);

    expect(verifyCheckout).not.toHaveBeenCalled();
  });

  it("forwards valid checkout verification to the payment service", async () => {
    const body = {
      bookingId,
      razorpay_order_id: "order_12345678",
      razorpay_payment_id: "pay_12345678",
      razorpay_signature: "a".repeat(64),
    };

    const response = await request(app.getHttpServer())
      .post("/api/v1/payments/verify")
      .set(authenticatedHeaders())
      .send(body)
      .expect(201);

    expect(response.body).toMatchObject({
      verified: true,
      paymentStatus: "captured",
    });

    expect(verifyCheckout).toHaveBeenCalledWith(
      {
        id: guestId,
        role: "GUEST",
        ownerProfileId: null,
      },
      body,
    );
  });

  it("rejects invalid payment reconciliation payloads", async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/payments/bookings/${bookingId}/reconcile`)
      .set(authenticatedHeaders())
      .send({ paymentId: "short" })
      .expect(400);

    expect(reconcilePaymentAttempt).not.toHaveBeenCalled();
  });

  it("forwards valid payment reconciliation requests", async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/payments/bookings/${bookingId}/reconcile`)
      .set(authenticatedHeaders())
      .send({ paymentId: "pay_12345678" })
      .expect(201);

    expect(response.body).toMatchObject({
      verified: true,
      paymentStatus: "captured",
    });

    expect(reconcilePaymentAttempt).toHaveBeenCalledWith(
      {
        id: guestId,
        role: "GUEST",
        ownerProfileId: null,
      },
      bookingId,
      "pay_12345678",
    );
  });

  it("passes the original raw body and provider headers to the Razorpay webhook service without CSRF", async () => {
    const rawPayload = '{"event":"payment.failed","payload":{}}';
    const signature = "test-webhook-signature";
    const eventId = "evt_http_test_001";

    await request(app.getHttpServer())
      .post("/api/v1/webhooks/razorpay")
      .set("Content-Type", "application/json")
      .set("x-razorpay-signature", signature)
      .set("x-razorpay-event-id", eventId)
      .send(rawPayload)
      .expect(201);

    expect(receiveWebhook).toHaveBeenCalledTimes(1);

    const [receivedBody, receivedSignature, receivedEventId] = receiveWebhook.mock.calls[0];

    expect(Buffer.isBuffer(receivedBody)).toBe(true);
    expect(receivedBody.toString("utf8")).toBe(rawPayload);
    expect(receivedSignature).toBe(signature);
    expect(receivedEventId).toBe(eventId);
  });
});
