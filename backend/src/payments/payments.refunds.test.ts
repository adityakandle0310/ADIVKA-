import { createHmac } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../generated/prisma/client.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import type { PaymentsService as PaymentsServiceType } from "./payments.service.js";

const provider = vi.hoisted(() => ({
  fetchPayment: vi.fn(),
  createRefund: vi.fn(),
  fetchRefund: vi.fn(),
  fetchRefunds: vi.fn(),
  commonHeaders: [] as Array<Record<string, string>>,
  lastAmount: 10000,
}));

vi.mock("razorpay", () => ({
  default: class RazorpayMock {
    api = {
      rq: {
        defaults: {
          headers: {
            common: (() => {
              const headers: Record<string, string> = {};
              provider.commonHeaders.push(headers);
              return headers;
            })(),
          },
        },
      },
    };
    payments = {
      fetch: provider.fetchPayment,
      refund: provider.createRefund,
      fetchRefund: provider.fetchRefund,
      fetchMultipleRefund: provider.fetchRefunds,
    };
  },
}));

const webhookSecret = "refund-webhook-secret-unit-test-only";
const admin: AuthenticatedActor = {
  id: "11111111-1111-4111-8111-111111111111",
  role: "ADMIN",
  ownerProfileId: null,
};
const guestId = "22222222-2222-4222-8222-222222222222";
const bookingId = "33333333-3333-4333-8333-333333333333";
const paymentId = "44444444-4444-4444-8444-444444444444";
const providerPaymentId = "pay_test_12345678";
const providerRefundId = "rfnd_test_12345678";

let PaymentsService: typeof PaymentsServiceType;

beforeAll(async () => {
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_unit_only");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "razorpay-test-secret-only");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", webhookSecret);
  const module = await import("./payments.service.js");
  PaymentsService = module.PaymentsService;
});

beforeEach(() => {
  vi.clearAllMocks();
  provider.commonHeaders.length = 0;
  provider.lastAmount = 10000;
  provider.fetchPayment.mockResolvedValue({
    id: providerPaymentId,
    order_id: "order_test_12345678",
    amount: 10000,
    currency: "INR",
    status: "captured",
    captured: true,
  });
  provider.createRefund.mockImplementation(
    async (id: string, input: { amount: number; receipt: string; currency?: string }) => ({
      ...(() => {
        provider.lastAmount = input.amount;
        return {
          id: providerRefundId,
          payment_id: id,
          amount: input.amount,
          currency: "INR",
          receipt: input.receipt,
          status: "pending",
        };
      })(),
    }),
  );
  provider.fetchRefund.mockImplementation(async (_payment: string, id: string) => ({
    id,
    payment_id: providerPaymentId,
    amount: provider.lastAmount,
    currency: "INR",
    status: "pending",
  }));
  provider.fetchRefunds.mockResolvedValue({ items: [] });
});

function createHarness() {
  const booking = {
    id: bookingId,
    guestId,
    reference: "ADV-2035-TEST0001",
    currency: "INR",
    status: "CONFIRMED",
    property: { title: "Test stay" },
  };
  const payment = {
    id: paymentId,
    bookingId,
    provider: "RAZORPAY",
    providerOrderId: "order_test_12345678",
    providerPaymentId,
    amountMinor: 10000n,
    currency: "INR",
    status: "CAPTURED",
    capturedAt: new Date("2035-04-01T00:00:00.000Z"),
    booking,
  };
  const refunds: Array<Record<string, unknown>> = [];
  const webhookEvents = new Map<
    string,
    { id: string; eventType: string; payloadHash: string; status: string }
  >();
  let nextRefundId = 0;

  const withPayment = (refund: Record<string, unknown> | undefined) =>
    refund ? { ...refund, payment: { ...payment, booking } } : null;
  const findRefund = (where: Record<string, string>) =>
    refunds.find((refund) => Object.entries(where).every(([key, value]) => refund[key] === value));
  const tx = {
    $queryRaw: vi.fn(async () => []),
    paymentWebhookEvent: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: { providerEventId: string; eventType: string; payloadHash: string };
        }) => {
          if (webhookEvents.has(data.providerEventId)) {
            throw new Prisma.PrismaClientKnownRequestError("duplicate webhook", {
              code: "P2002",
              clientVersion: "test",
            });
          }
          const row = { id: data.providerEventId, ...data, status: "RECEIVED" };
          webhookEvents.set(row.id, row);
          return row;
        },
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
          const row = webhookEvents.get(where.id)!;
          row.status = data.status;
          return row;
        },
      ),
    },
    refund: {
      findUnique: vi.fn(async ({ where }: { where: Record<string, string> }) =>
        withPayment(findRefund(where)),
      ),
      findMany: vi.fn(
        async ({ where }: { where?: { paymentId?: string; status?: { in?: string[] } } }) =>
          refunds
            .filter((refund) => !where?.paymentId || refund.paymentId === where.paymentId)
            .filter(
              (refund) => !where?.status?.in || where.status.in.includes(String(refund.status)),
            )
            .map((refund) => ({ amountMinor: refund.amountMinor, status: refund.status })),
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          ...data,
          id: data.id ?? `local-refund-${++nextRefundId}`,
          createdAt: new Date("2035-04-01T00:00:00.000Z"),
          updatedAt: new Date("2035-04-01T00:00:00.000Z"),
        };
        refunds.push(row);
        return row;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = findRefund(where)!;
          Object.assign(row, data);
          return row;
        },
      ),
    },
    payment: {
      findUnique: vi.fn(async () => ({ ...payment, booking })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(payment, data);
        return payment;
      }),
    },
    auditLog: { create: vi.fn(async () => ({})) },
    notification: { createMany: vi.fn(async () => ({ count: 1 })) },
  };
  let transactionTail = Promise.resolve();
  const prisma = {
    payment: {
      findUnique: vi.fn(async () => ({ ...payment, booking })),
    },
    refund: {
      findUnique: vi.fn(async ({ where }: { where: Record<string, string> }) =>
        withPayment(findRefund(where)),
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = findRefund(where)!;
          Object.assign(row, data);
          return row;
        },
      ),
    },
    paymentWebhookEvent: {
      findUnique: vi.fn(async ({ where }: { where: { providerEventId: string } }) => {
        const row = webhookEvents.get(where.providerEventId);
        return row ? { ...row } : null;
      }),
    },
    auditLog: { create: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (work: (transaction: typeof tx) => Promise<unknown>) => {
      let release!: () => void;
      const previous = transactionTail;
      transactionTail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await work(tx);
      } finally {
        release();
      }
    }),
  };
  const service = new PaymentsService(prisma as never, { record: vi.fn() } as never);
  return { service, prisma, tx, payment, booking, refunds, webhookEvents };
}

function signedRefundEvent(event: string, eventId: string, status: string, receipt: string) {
  const body = Buffer.from(
    JSON.stringify({
      event,
      payload: {
        refund: {
          entity: {
            id: providerRefundId,
            payment_id: providerPaymentId,
            amount: 10000,
            currency: "INR",
            receipt,
            status,
          },
        },
        payment: { entity: { id: providerPaymentId } },
      },
    }),
  );
  const signature = createHmac("sha256", webhookSecret).update(body).digest("hex");
  return { body, signature, eventId };
}

async function submitFullRefund(h: ReturnType<typeof createHarness>, key = "refund-key-0001") {
  return h.service.createAdminRefund(
    admin,
    paymentId,
    { reason: "Guest requested cancellation" },
    key,
  );
}

describe("admin Razorpay refunds", () => {
  it("submits a full refund with a stable provider idempotency key and does not equate acceptance with success", async () => {
    const h = createHarness();
    const result = await submitFullRefund(h);

    expect(result).toMatchObject({ amountMinor: 10000n, status: "SUBMITTED", providerRefundId });
    expect(h.payment.status).toBe("REFUND_PENDING");
    expect(provider.createRefund).toHaveBeenCalledWith(
      providerPaymentId,
      expect.objectContaining({ amount: 10000, speed: "normal", receipt: result.id }),
    );
    expect(
      provider.commonHeaders.some((headers) =>
        /^[a-f0-9]{32}$/.test(headers["X-Refund-Idempotency"] ?? ""),
      ),
    ).toBe(true);
    expect(h.tx.notification.createMany).toHaveBeenCalled();
  });

  it("supports partial refunds and rejects a request that exceeds the reserved balance", async () => {
    const h = createHarness();
    const partial = await h.service.createAdminRefund(
      admin,
      paymentId,
      { amountMinor: 3000, reason: "Guest requested a partial refund" },
      "refund-key-partial-1",
    );
    expect(partial).toMatchObject({ amountMinor: 3000n, status: "SUBMITTED" });
    await expect(
      h.service.createAdminRefund(
        admin,
        paymentId,
        { amountMinor: 8000, reason: "Another partial refund" },
        "refund-key-partial-2",
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(provider.createRefund).toHaveBeenCalledTimes(1);
  });

  it("replays the same idempotency key without creating a second provider refund", async () => {
    const h = createHarness();
    await submitFullRefund(h);
    const replay = await submitFullRefund(h);
    expect(replay).toMatchObject({ status: "SUBMITTED", providerRefundId });
    expect(provider.createRefund).toHaveBeenCalledTimes(1);
  });

  it("rejects reuse of an idempotency key for a different request body", async () => {
    const h = createHarness();
    await submitFullRefund(h);
    await expect(
      h.service.createAdminRefund(
        admin,
        paymentId,
        { amountMinor: 5000, reason: "Different refund request" },
        "refund-key-0001",
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("serializes simultaneous refund requests so their reserved total cannot exceed capture", async () => {
    const h = createHarness();
    const results = await Promise.allSettled([
      h.service.createAdminRefund(
        admin,
        paymentId,
        { reason: "First administrator refund" },
        "refund-key-race-001",
      ),
      h.service.createAdminRefund(
        admin,
        paymentId,
        { reason: "Second administrator refund" },
        "refund-key-race-002",
      ),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(h.refunds.reduce((sum, refund) => sum + Number(refund.amountMinor), 0)).toBe(10000);
    expect(provider.createRefund).toHaveBeenCalledTimes(1);
  });

  it("keeps the requested amount reserved after a provider timeout", async () => {
    const h = createHarness();
    provider.createRefund.mockRejectedValueOnce(new Error("network timeout"));
    await expect(submitFullRefund(h)).rejects.toMatchObject({ status: 503 });
    expect(h.refunds).toHaveLength(1);
    expect(h.refunds[0]).toMatchObject({ status: "SUBMITTED", amountMinor: 10000n });
    expect(h.payment.status).toBe("REFUND_PENDING");
  });

  it("marks a refund processed only after a provider fetch confirms it", async () => {
    const h = createHarness();
    await submitFullRefund(h);
    provider.fetchRefund.mockResolvedValueOnce({
      id: providerRefundId,
      payment_id: providerPaymentId,
      amount: 10000,
      currency: "INR",
      receipt: h.refunds[0].id,
      status: "processed",
    });

    const result = await h.service.reconcileAdminRefund(admin, String(h.refunds[0].id));
    expect(result).toMatchObject({ status: "PROCESSED" });
    expect(h.payment.status).toBe("REFUNDED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "refund.processed" }) }),
    );
  });

  it("keeps a failed refund separate from the unchanged booking and restores captured payment status", async () => {
    const h = createHarness();
    await submitFullRefund(h);
    provider.fetchRefund.mockResolvedValueOnce({
      id: providerRefundId,
      payment_id: providerPaymentId,
      amount: 10000,
      currency: "INR",
      receipt: h.refunds[0].id,
      status: "failed",
    });
    const result = await h.service.reconcileAdminRefund(admin, String(h.refunds[0].id));
    expect(result).toMatchObject({ status: "FAILED" });
    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.tx.notification.createMany).toHaveBeenCalledTimes(2);
  });

  it("deduplicates refund webhooks and ignores an out-of-order created event after processing", async () => {
    const h = createHarness();
    await submitFullRefund(h);
    const receipt = String(h.refunds[0].id);
    const processed = signedRefundEvent(
      "refund.processed",
      "evt_refund_processed_01",
      "processed",
      receipt,
    );
    await h.service.receiveWebhook(processed.body, processed.signature, processed.eventId);
    const duplicate = await h.service.receiveWebhook(
      processed.body,
      processed.signature,
      processed.eventId,
    );
    const created = signedRefundEvent(
      "refund.created",
      "evt_refund_created_late_01",
      "processed",
      receipt,
    );
    await h.service.receiveWebhook(created.body, created.signature, created.eventId);

    expect(duplicate).toEqual({ received: true, duplicate: true });
    expect(h.refunds[0]).toMatchObject({ status: "PROCESSED" });
    expect(h.payment.status).toBe("REFUNDED");
    expect(h.webhookEvents.get(created.eventId)?.status).toBe("PROCESSED");
  });

  it("rejects invalid refund webhook signatures without updating the refund", async () => {
    const h = createHarness();
    await submitFullRefund(h);
    const event = signedRefundEvent(
      "refund.processed",
      "evt_refund_bad_sig_01",
      "processed",
      String(h.refunds[0].id),
    );
    await expect(h.service.receiveWebhook(event.body, "bad", event.eventId)).rejects.toMatchObject({
      status: 401,
    });
    expect(h.refunds[0]).toMatchObject({ status: "SUBMITTED" });
  });

  it("refuses provider refunds whose payment, amount or currency does not match", async () => {
    const h = createHarness();
    provider.createRefund.mockResolvedValueOnce({
      id: providerRefundId,
      payment_id: "pay_wrong_12345678",
      amount: 10000,
      currency: "INR",
      receipt: "unused",
      status: "processed",
    });
    await expect(submitFullRefund(h)).rejects.toMatchObject({ status: 503 });
    expect(h.refunds[0]).toMatchObject({ status: "SUBMITTED" });
    expect(h.refunds[0]).not.toHaveProperty("providerRefundId");
  });

  it("rejects refund attempts for non-admin actors", async () => {
    await expect(
      createHarness().service.createAdminRefund(
        { ...admin, role: "OWNER" },
        paymentId,
        { reason: "Owner cannot refund" },
        "refund-key-owner-1",
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("rejects refunds for payments owned by another provider", async () => {
    const h = createHarness();
    h.payment.provider = "OTHER_PROVIDER";
    await expect(submitFullRefund(h)).rejects.toMatchObject({ status: 409 });
    expect(provider.fetchPayment).not.toHaveBeenCalled();
    expect(h.refunds).toHaveLength(0);
  });
});
