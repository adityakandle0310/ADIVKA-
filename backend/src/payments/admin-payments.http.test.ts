import type { Request, Response, NextFunction } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { AdminPaymentsController, AdminRefundsController } from "./payments.controller.js";
import { PaymentsService } from "./payments.service.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PrismaService } from "../prisma/prisma.service.js";

const ids = {
  guest: "11111111-1111-4111-8111-111111111111",
  owner: "22222222-2222-4222-8222-222222222222",
  admin: "33333333-3333-4333-8333-333333333333",
  support: "44444444-4444-4444-8444-444444444444",
};
const paymentId = "55555555-5555-4555-8555-555555555555";
const refundId = "66666666-6666-4666-8666-666666666666";
const csrfToken = "test-csrf-token-for-admin-payment-tests";

vi.mock("../config/env.js", () => ({
  env: {
    NODE_ENV: "test",
    DEV_AUTH_ENABLED: false,
    WEB_ORIGIN: "http://127.0.0.1:3000",
  },
}));

const accounts = Object.fromEntries(
  Object.entries(ids).map(([role, id]) => [
    id,
    {
      id,
      role: role.toUpperCase(),
      ownerProfile: role === "owner" ? { id: "owner-profile-001" } : null,
      authVersion: 1,
      isActive: true,
      emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    },
  ]),
);

describe("Admin payment management HTTP authorization and validation", () => {
  let app: INestApplication;
  const userFindUnique = vi.fn();
  const listAdminPaymentReviews = vi.fn();
  const getAdminPaymentDetail = vi.fn();
  const reviewAdminPayment = vi.fn();
  const createAdminRefund = vi.fn();
  const reconcileAdminRefund = vi.fn();
  const payments = {
    listAdminPaymentReviews,
    getAdminPaymentDetail,
    reviewAdminPayment,
    createAdminRefund,
    reconcileAdminRefund,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminPaymentsController, AdminRefundsController],
      providers: [
        AuthenticationGuard,
        RolesGuard,
        { provide: PaymentsService, useValue: payments },
        { provide: PrismaService, useValue: { user: { findUnique: userFindUnique } } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const userId = req.header("x-test-user-id");
      Object.assign(req, {
        session: { ...(userId ? { userId, authVersion: 1 } : {}), csrfToken },
      });
      next();
    });
    app.useGlobalGuards(new CsrfGuard());
    app.setGlobalPrefix("api/v1");
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    userFindUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        accounts[where.id as keyof typeof accounts] ?? null,
    );
    listAdminPaymentReviews.mockResolvedValue({
      items: [],
      page: 2,
      pageSize: 10,
      total: 12,
      totalPages: 2,
    });
    getAdminPaymentDetail.mockResolvedValue({ id: paymentId });
    reviewAdminPayment.mockResolvedValue({ decision: "hold_unavailable" });
    createAdminRefund.mockResolvedValue({ id: refundId, status: "SUBMITTED" });
    reconcileAdminRefund.mockResolvedValue({ id: refundId, status: "PROCESSED" });
  });

  afterAll(async () => app.close());

  function headers(userId: string) {
    return { Origin: "http://127.0.0.1:3000", "x-csrf-token": csrfToken, "x-test-user-id": userId };
  }

  it("rejects anonymous, guest, owner and support access to the admin queue", async () => {
    await request(app.getHttpServer()).get("/api/v1/admin/payments/review").expect(401);
    for (const role of ["guest", "owner", "support"] as const) {
      await request(app.getHttpServer())
        .get("/api/v1/admin/payments/review")
        .set(headers(ids[role]))
        .expect(403);
    }
    expect(listAdminPaymentReviews).not.toHaveBeenCalled();
  });

  it("validates and forwards paginated review queue filters for an administrator", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/admin/payments/review?page=2&pageSize=10&status=REVIEW_REQUIRED&search=Garden")
      .set(headers(ids.admin))
      .expect(200);
    expect(response.body).toMatchObject({ page: 2, pageSize: 10, total: 12 });
    expect(listAdminPaymentReviews).toHaveBeenCalledWith(
      {
        id: ids.admin,
        role: "ADMIN",
        ownerProfileId: null,
      },
      {
        page: 2,
        pageSize: 10,
        status: "REVIEW_REQUIRED",
        search: "Garden",
      },
    );
    await request(app.getHttpServer())
      .get("/api/v1/admin/payments/review?pageSize=101")
      .set(headers(ids.admin))
      .expect(400);
  });

  it("requires an audited review reason and forwards the administrator actor", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/admin/payments/not-a-uuid/review")
      .set(headers(ids.admin))
      .send({ reason: "Provider capture reconciliation" })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/payments/${paymentId}/review`)
      .set(headers(ids.admin))
      .send({ reason: "no" })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/payments/${paymentId}/review`)
      .set(headers(ids.admin))
      .send({ reason: "Provider capture reconciliation" })
      .expect(201);
    expect(reviewAdminPayment).toHaveBeenCalledWith(
      { id: ids.admin, role: "ADMIN", ownerProfileId: null },
      paymentId,
      "Provider capture reconciliation",
    );
  });

  it("requires a valid refund payload and idempotency key before dispatch", async () => {
    const url = `/api/v1/admin/payments/${paymentId}/refunds`;
    await request(app.getHttpServer())
      .post(url)
      .set(headers(ids.admin))
      .send({ reason: "Guest request" })
      .expect(400);
    await request(app.getHttpServer())
      .post(url)
      .set(headers(ids.admin))
      .set("Idempotency-Key", "refund-key-0001")
      .send({ amountMinor: 0, reason: "Guest request" })
      .expect(400);
    await request(app.getHttpServer())
      .post(url)
      .set(headers(ids.admin))
      .set("Idempotency-Key", "refund-key-0001")
      .send({ amountMinor: 5000, reason: "Guest requested partial refund" })
      .expect(201);
    expect(createAdminRefund).toHaveBeenCalledWith(
      { id: ids.admin, role: "ADMIN", ownerProfileId: null },
      paymentId,
      { amountMinor: 5000, reason: "Guest requested partial refund" },
      "refund-key-0001",
    );
  });

  it("allows only an administrator to reconcile a refund", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/admin/refunds/not-a-uuid/reconcile")
      .set(headers(ids.admin))
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/refunds/${refundId}/reconcile`)
      .set(headers(ids.owner))
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/refunds/${refundId}/reconcile`)
      .set(headers(ids.admin))
      .expect(201);
    expect(reconcileAdminRefund).toHaveBeenCalledWith(
      { id: ids.admin, role: "ADMIN", ownerProfileId: null },
      refundId,
    );
  });
});
