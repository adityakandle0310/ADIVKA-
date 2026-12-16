import { createHmac } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../generated/prisma/client.js";
import { checkoutSignature } from "./payment-signatures.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import type { PaymentsService as PaymentsServiceType } from "./payments.service.js";

const provider = vi.hoisted(() => ({
  fetch: vi.fn(),
  capture: vi.fn(),
  fetchPayments: vi.fn(),
  createOrder: vi.fn(),
}));

vi.mock("razorpay", () => ({
  default: class RazorpayMock {
    payments = { fetch: provider.fetch, capture: provider.capture };
    orders = { fetchPayments: provider.fetchPayments, create: provider.createOrder };
  },
}));

const webhookSecret = "webhook_secret_for_unit_tests_only";
const checkoutSecret = "checkout_secret_for_unit_tests_only";
const actor: AuthenticatedActor = {
  id: "11111111-1111-4111-8111-111111111111",
  role: "GUEST",
  ownerProfileId: null,
};
const adminActor: AuthenticatedActor = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  role: "ADMIN",
  ownerProfileId: null,
};
const bookingId = "22222222-2222-4222-8222-222222222222";
const paymentRowId = "33333333-3333-4333-8333-333333333333";
const roomTypeId = "44444444-4444-4444-8444-444444444444";
const orderId = "order_12345678";
const firstPaymentId = "pay_12345678";
const date = new Date("2035-04-12T00:00:00.000Z");

let PaymentsService: typeof PaymentsServiceType;

beforeAll(async () => {
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_unit_only");
  vi.stubEnv("RAZORPAY_KEY_SECRET", checkoutSecret);
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", webhookSecret);
  const module = await import("./payments.service.js");
  PaymentsService = module.PaymentsService;
});

beforeEach(() => {
  vi.clearAllMocks();
  provider.createOrder.mockReset();
  vi.stubEnv("RAZORPAY_CAPTURE_AUTHORIZED", "false");
});

function createHarness() {
  const line = { roomTypeId, date, units: 1 };
  const hold: { id: string; status: string; expiresAt: Date; lines: (typeof line)[] } = {
    id: "55555555-5555-4555-8555-555555555555",
    status: "ACTIVE",
    expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    lines: [line],
  };
  const booking: {
    id: string;
    guestId: string;
    mode: string;
    status: string;
    paymentDeadline: Date | null;
    currency: string;
    reference: string;
    checkIn: Date;
    checkOut: Date;
    totalMinor: bigint;
    guestCount: number;
    roomCount: number;
    hold: typeof hold;
  } = {
    id: bookingId,
    guestId: actor.id,
    mode: "INSTANT",
    status: "PAYMENT_PENDING",
    paymentDeadline: new Date("2099-01-01T00:00:00.000Z"),
    currency: "INR",
    reference: "ADV-2035-TEST0001",
    checkIn: date,
    checkOut: new Date("2035-04-13T00:00:00.000Z"),
    totalMinor: 10000n,
    guestCount: 2,
    roomCount: 1,
    hold,
  };
  const payment: {
    id: string;
    bookingId: string;
    provider: string;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    amountMinor: bigint;
    currency: string;
    status: string;
    booking: typeof booking;
  } = {
    id: paymentRowId,
    bookingId,
    provider: "RAZORPAY",
    providerOrderId: orderId,
    providerPaymentId: null,
    amountMinor: 10000n,
    currency: "INR",
    status: "CREATED",
    booking,
  };
  const webhookEvents = new Map<
    string,
    { id: string; status: string; eventType: string; payloadHash: string }
  >();
  let failNextPaymentUpdate = false;

  const tx = {
    paymentWebhookEvent: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: { providerEventId: string; eventType: string; payloadHash: string };
        }) => {
          if (webhookEvents.has(data.providerEventId)) {
            throw new Prisma.PrismaClientKnownRequestError("duplicate event", {
              code: "P2002",
              clientVersion: "test",
            });
          }
          const record = {
            id: data.providerEventId,
            status: "RECEIVED",
            eventType: data.eventType,
            payloadHash: data.payloadHash,
          };
          webhookEvents.set(data.providerEventId, record);
          return record;
        },
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
          const record = webhookEvents.get(where.id);
          if (!record) throw new Error("Missing webhook event in test transaction.");
          record.status = data.status;
          return record;
        },
      ),
    },
    payment: {
      findFirst: vi.fn(async () => ({ ...payment, booking })),
      findUnique: vi.fn(async () => ({ ...payment })),
      update: vi.fn(async ({ data }: { where: { id: string }; data: Record<string, unknown> }) => {
        if (failNextPaymentUpdate) {
          failNextPaymentUpdate = false;
          throw new Error("simulated payment table outage");
        }
        Object.assign(payment, data);
        return payment;
      }),
    },
    booking: {
      findUnique: vi.fn(async () => ({
        ...booking,
        property: { title: "Development stay" },
      })),
      update: vi.fn(async ({ data }: { where: { id: string }; data: { status: string } }) => {
        booking.status = data.status;
        return booking;
      }),
    },
    bookingStatusHistory: { create: vi.fn(async () => ({})) },
    notification: { createMany: vi.fn(async () => ({ count: 1 })) },
    auditLog: { create: vi.fn(async () => ({})) },
    inventoryDay: {
      findMany: vi.fn(async () => [{ ...line, heldUnits: 1 }]),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    inventoryHold: { update: vi.fn(async () => ({})) },
  };

  const prisma = {
    booking: { findFirst: vi.fn(async () => ({ ...booking, payment: { ...payment }, hold })) },
    payment: {
      findUnique: vi.fn(async () => ({ ...payment })),
      findFirst: vi.fn(async () => ({ ...payment })),
      updateMany: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(payment, data);
        return { count: 1 };
      }),
    },
    paymentWebhookEvent: {
      findUnique: vi.fn(async ({ where }: { where: { providerEventId: string } }) => {
        const record = webhookEvents.get(where.providerEventId);
        return record
          ? { id: record.id, eventType: record.eventType, payloadHash: record.payloadHash }
          : null;
      }),
    },
    auditLog: { create: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (work: (transaction: typeof tx) => Promise<unknown>) => {
      const paymentSnapshot = { ...payment };
      const bookingStatus = booking.status;
      const holdStatus = hold.status;
      const eventSnapshot = new Map([...webhookEvents].map(([id, value]) => [id, { ...value }]));
      try {
        return await work(tx);
      } catch (error) {
        Object.assign(payment, paymentSnapshot);
        booking.status = bookingStatus;
        hold.status = holdStatus;
        webhookEvents.clear();
        for (const [id, value] of eventSnapshot) webhookEvents.set(id, value);
        throw error;
      }
    }),
  };
  const audit = { record: vi.fn() };
  const service = new PaymentsService(prisma as never, audit as never);
  return {
    audit,
    service,
    tx,
    prisma,
    payment,
    booking,
    hold,
    webhookEvents,
    failPaymentUpdate: () => {
      failNextPaymentUpdate = true;
    },
  };
}

function signedEvent(payload: unknown, eventId: string, eventName = "payment.failed") {
  const rawBody = Buffer.from(JSON.stringify({ event: eventName, payload }));
  const signature = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return { rawBody, signature, eventId };
}

function paymentEntity(overrides: Record<string, unknown> = {}) {
  return {
    id: firstPaymentId,
    entity: "payment",
    order_id: orderId,
    amount: 10000,
    currency: "INR",
    status: "failed",
    captured: false,
    ...overrides,
  };
}
describe("Razorpay test order creation", () => {
  it("creates a new test order for a valid booking", async () => {
    const h = createHarness();
    h.payment.providerOrderId = null;

    provider.createOrder.mockResolvedValue({
      id: "order_new12345",
      amount: 10000,
      currency: "INR",
    });

    const result = await h.service.createTestOrder(actor, bookingId);

    expect(result).toEqual({
      orderId: "order_new12345",
      amount: 10000,
      currency: "INR",
      keyId: "rzp_test_unit_only",
      testMode: true,
    });

    expect(provider.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 10000,
        currency: "INR",
        notes: { bookingId },
      }),
    );

    expect(h.prisma.payment.updateMany).toHaveBeenCalledTimes(2);
    expect(h.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: actor.id,
        action: "payment.test_order_created",
        resource: "payment",
        resourceId: paymentRowId,
      }),
    );
  });

  it("reuses an existing provider order instead of creating another", async () => {
    const h = createHarness();

    const result = await h.service.createTestOrder(actor, bookingId);

    expect(result).toMatchObject({
      orderId,
      amount: 10000,
      currency: "INR",
      testMode: true,
    });

    expect(provider.createOrder).not.toHaveBeenCalled();
    expect(h.prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a booking that cannot be found for the guest", async () => {
    const h = createHarness();

    h.prisma.booking.findFirst.mockResolvedValueOnce(null as never);

    await expect(h.service.createTestOrder(actor, bookingId)).rejects.toThrow("Booking not found.");

    expect(provider.createOrder).not.toHaveBeenCalled();
  });

  it("allows payment-order creation after owner approval while its fifteen-minute window is open", async () => {
    const h = createHarness();
    h.booking.mode = "OWNER_APPROVAL";

    await expect(h.service.createTestOrder(actor, bookingId)).resolves.toMatchObject({
      orderId,
      testMode: true,
    });

    expect(provider.createOrder).not.toHaveBeenCalled();
  });

  it("rejects an expired inventory hold", async () => {
    const h = createHarness();
    h.hold.expiresAt = new Date("2000-01-01T00:00:00.000Z");

    await expect(h.service.createTestOrder(actor, bookingId)).rejects.toThrow(
      "The payment window or inventory hold has expired.",
    );

    expect(provider.createOrder).not.toHaveBeenCalled();
  });

  it("prevents order creation when another request already claimed it", async () => {
    const h = createHarness();
    h.payment.providerOrderId = null;

    h.prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(h.service.createTestOrder(actor, bookingId)).rejects.toThrow(
      "Payment order creation is already in progress.",
    );

    expect(provider.createOrder).not.toHaveBeenCalled();
  });

  it("marks the payment for review when the provider order creation fails", async () => {
    const h = createHarness();
    h.payment.providerOrderId = null;

    provider.createOrder.mockRejectedValue(new Error("Simulated provider failure"));

    await expect(h.service.createTestOrder(actor, bookingId)).rejects.toThrow(
      "The test payment order could not be confirmed.",
    );

    expect(h.prisma.payment.updateMany).toHaveBeenCalledTimes(2);

    expect(h.prisma.payment.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          status: "REVIEW_REQUIRED",
          orderCreationToken: null,
          orderCreationExpiresAt: null,
        }),
      }),
    );
  });
});

describe("Razorpay webhook payment lifecycle", () => {
  it("persists a valid signed payment.failed event", async () => {
    const h = createHarness();
    const request = signedEvent({ payment: { entity: paymentEntity() } }, "evt_failed_001");

    const result = await h.service.receiveWebhook(
      request.rawBody,
      request.signature,
      request.eventId,
    );

    expect(result).toEqual({ received: true, bookingStatus: undefined });
    expect(h.payment.status).toBe("FAILED");
    expect(h.payment.providerPaymentId).toBe(firstPaymentId);
    expect(h.webhookEvents.get(request.eventId)?.status).toBe("PROCESSED");
    expect(h.tx.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          recipientId: actor.id,
          type: "PAYMENT_FAILED",
          payload: expect.objectContaining({
            reference: "ADV-2035-TEST0001",
            recipientRole: "GUEST",
          }),
        }),
      ],
      skipDuplicates: true,
    });
  });

  it("persists authorization without capturing or confirming the booking", async () => {
    const h = createHarness();
    const request = signedEvent(
      { payment: { entity: paymentEntity({ status: "authorized" }) } },
      "evt_auth_001",
      "payment.authorized",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("AUTHORIZED");
    expect(h.booking.status).toBe("PAYMENT_PENDING");
    expect(h.tx.inventoryDay.updateMany).not.toHaveBeenCalled();
  });

  it("routes a delayed authorization after owner payment expiry to review", async () => {
    const h = createHarness();
    h.booking.mode = "OWNER_APPROVAL";
    h.booking.status = "EXPIRED";
    h.booking.paymentDeadline = new Date("2000-01-01T00:00:00.000Z");
    h.payment.status = "EXPIRED";
    h.hold.status = "EXPIRED";
    h.hold.expiresAt = new Date("2000-01-01T00:00:00.000Z");
    const request = signedEvent(
      { payment: { entity: paymentEntity({ status: "authorized" }) } },
      "evt_owner_late_authorization",
      "payment.authorized",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("REVIEW_REQUIRED");
    expect(h.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
    expect(h.tx.bookingStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ toStatus: "PAYMENT_REVIEW_REQUIRED" }),
    });
  });

  it("does not let a delayed failure overwrite an expired payment", async () => {
    const h = createHarness();
    h.booking.mode = "OWNER_APPROVAL";
    h.booking.status = "EXPIRED";
    h.booking.paymentDeadline = new Date("2000-01-01T00:00:00.000Z");
    h.payment.status = "EXPIRED";
    h.hold.status = "EXPIRED";
    h.hold.expiresAt = new Date("2000-01-01T00:00:00.000Z");
    const request = signedEvent({ payment: { entity: paymentEntity() } }, "evt_owner_late_failure");

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("EXPIRED");
    expect(h.booking.status).toBe("EXPIRED");
  });

  it("allows an authorized attempt to transition to a verified failure", async () => {
    const h = createHarness();
    h.payment.status = "AUTHORIZED";
    h.payment.providerPaymentId = firstPaymentId;
    const request = signedEvent(
      { payment: { entity: paymentEntity() } },
      "evt_authorized_then_failed",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("FAILED");
    expect(h.booking.status).toBe("PAYMENT_PENDING");
  });

  it("captures and confirms once, including a later order.paid event", async () => {
    const h = createHarness();
    const captured = paymentEntity({ status: "captured", captured: true });
    const first = signedEvent(
      { payment: { entity: captured } },
      "evt_capture_001",
      "payment.captured",
    );
    const second = signedEvent(
      {
        payment: { entity: captured },
        order: { entity: { id: orderId, amount: 10000, amount_paid: 10000, status: "paid" } },
      },
      "evt_order_paid_001",
      "order.paid",
    );

    await h.service.receiveWebhook(first.rawBody, first.signature, first.eventId);
    await h.service.receiveWebhook(second.rawBody, second.signature, second.eventId);

    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.bookingStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  it("confirms an owner-approved booking only after a verified capture within its payment window", async () => {
    const h = createHarness();
    h.booking.mode = "OWNER_APPROVAL";
    h.booking.paymentDeadline = new Date("2099-01-01T00:00:00.000Z");
    const request = signedEvent(
      { payment: { entity: paymentEntity({ status: "captured", captured: true }) } },
      "evt_owner_approval_capture",
      "payment.captured",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
  });

  it("does not confirm an owner-approved capture after its payment window closes", async () => {
    const h = createHarness();
    h.booking.mode = "OWNER_APPROVAL";
    h.booking.status = "EXPIRED";
    h.booking.paymentDeadline = new Date("2000-01-01T00:00:00.000Z");
    h.hold.status = "EXPIRED";
    h.hold.expiresAt = new Date("2000-01-01T00:00:00.000Z");
    const request = signedEvent(
      { payment: { entity: paymentEntity({ status: "captured", captured: true }) } },
      "evt_owner_late_capture",
      "payment.captured",
    );

    const result = await h.service.receiveWebhook(
      request.rawBody,
      request.signature,
      request.eventId,
    );

    expect(result).toMatchObject({ bookingStatus: "PAYMENT_REVIEW_REQUIRED" });
    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
    expect(h.tx.inventoryDay.updateMany).not.toHaveBeenCalled();
  });

  it("ignores order.paid when its order snapshot does not match the payment", async () => {
    const h = createHarness();
    const request = signedEvent(
      {
        payment: { entity: paymentEntity({ status: "captured", captured: true }) },
        order: {
          entity: { id: "order_wrong_123", amount: 10000, amount_paid: 10000, status: "paid" },
        },
      },
      "evt_wrong_order_snapshot",
      "order.paid",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("CREATED");
    expect(h.booking.status).toBe("PAYMENT_PENDING");
    expect(h.webhookEvents.get(request.eventId)?.status).toBe("IGNORED");
  });

  it("does not let a failed event overwrite a captured payment", async () => {
    const h = createHarness();
    h.payment.status = "CAPTURED";
    h.payment.providerPaymentId = firstPaymentId;
    h.booking.status = "CONFIRMED";
    const request = signedEvent({ payment: { entity: paymentEntity() } }, "evt_late_failed_001");

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.webhookEvents.get(request.eventId)?.status).toBe("IGNORED");
  });

  it("allows a later capture to recover a failed payment attempt", async () => {
    const h = createHarness();
    const failed = signedEvent(
      { payment: { entity: paymentEntity() } },
      "evt_failed_before_capture",
    );
    const captured = signedEvent(
      {
        payment: {
          entity: paymentEntity({ id: "pay_87654321", status: "captured", captured: true }),
        },
      },
      "evt_capture_after_failed",
      "payment.captured",
    );

    await h.service.receiveWebhook(failed.rawBody, failed.signature, failed.eventId);
    await h.service.receiveWebhook(captured.rawBody, captured.signature, captured.eventId);

    expect(h.payment.status).toBe("CAPTURED");
    expect(h.payment.providerPaymentId).toBe("pay_87654321");
    expect(h.booking.status).toBe("CONFIRMED");
  });

  it("does not confirm a capture after the booking was cancelled or the hold expired", async () => {
    for (const state of ["CANCELLED", "EXPIRED"]) {
      const h = createHarness();
      h.booking.status = state;
      h.hold.status = "RELEASED";
      const request = signedEvent(
        { payment: { entity: paymentEntity({ status: "captured", captured: true }) } },
        `evt_late_capture_${state}`,
        "payment.captured",
      );

      const result = await h.service.receiveWebhook(
        request.rawBody,
        request.signature,
        request.eventId,
      );

      expect(result).toMatchObject({ bookingStatus: "PAYMENT_REVIEW_REQUIRED" });
      expect(h.payment.status).toBe("CAPTURED");
      expect(h.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
      expect(h.tx.inventoryDay.updateMany).not.toHaveBeenCalled();
    }
  });

  it("sends amount or currency mismatches to review", async () => {
    const h = createHarness();
    const request = signedEvent(
      { payment: { entity: paymentEntity({ amount: 9000 }) } },
      "evt_mismatch_001",
      "payment.captured",
    );
    const malformedStatus = {
      ...paymentEntity({ amount: 9000, status: "captured", captured: true }),
    };
    const captured = signedEvent(
      { payment: { entity: malformedStatus } },
      "evt_mismatch_capture_001",
      "payment.captured",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);
    await h.service.receiveWebhook(captured.rawBody, captured.signature, captured.eventId);

    expect(h.payment.status).toBe("REVIEW_REQUIRED");
    expect(h.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
    expect(h.tx.bookingStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  it("deduplicates the same event ID and safely ignores an unknown event", async () => {
    const h = createHarness();
    const request = signedEvent({ payment: { entity: paymentEntity() } }, "evt_duplicate_001");
    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    const duplicate = await h.service.receiveWebhook(
      request.rawBody,
      request.signature,
      request.eventId,
    );
    const reusedId = signedEvent(
      { payment: { entity: paymentEntity({ amount: 9000 }) } },
      request.eventId,
    );
    const unknown = signedEvent(
      { payment: { entity: paymentEntity() } },
      "evt_unknown_001",
      "payment.disputed",
    );
    await h.service.receiveWebhook(unknown.rawBody, unknown.signature, unknown.eventId);

    expect(duplicate).toEqual({ received: true, duplicate: true });
    await expect(
      h.service.receiveWebhook(reusedId.rawBody, reusedId.signature, reusedId.eventId),
    ).rejects.toMatchObject({ status: 409 });
    expect(h.payment.status).toBe("FAILED");
    expect(h.webhookEvents.get(unknown.eventId)?.status).toBe("IGNORED");
  });

  it("rejects missing/invalid signatures, missing event IDs, and malformed JSON", async () => {
    const h = createHarness();
    const request = signedEvent({ payment: { entity: paymentEntity() } }, "evt_validation_001");

    await expect(
      h.service.receiveWebhook(request.rawBody, undefined, request.eventId),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      h.service.receiveWebhook(request.rawBody, request.signature, undefined),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      h.service.receiveWebhook(request.rawBody, "bad-signature", request.eventId),
    ).rejects.toMatchObject({ status: 401 });
    const malformed = Buffer.from("{");
    const signature = createHmac("sha256", webhookSecret).update(malformed).digest("hex");
    await expect(
      h.service.receiveWebhook(malformed, signature, "evt_bad_json_001"),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("retries after a database failure during payment processing", async () => {
    const h = createHarness();
    const request = signedEvent({ payment: { entity: paymentEntity() } }, "evt_db_retry_001");
    h.failPaymentUpdate();

    await expect(
      h.service.receiveWebhook(request.rawBody, request.signature, request.eventId),
    ).rejects.toThrow("simulated payment table outage");
    expect(h.payment.status).toBe("CREATED");
    expect(h.webhookEvents.has(request.eventId)).toBe(false);

    await expect(
      h.service.receiveWebhook(request.rawBody, request.signature, request.eventId),
    ).resolves.toMatchObject({ received: true });
    expect(h.payment.status).toBe("FAILED");
    expect(h.webhookEvents.get(request.eventId)?.status).toBe("PROCESSED");
  });

  it("can associate a failure with a known provider payment when order_id is null", async () => {
    const h = createHarness();
    h.payment.providerPaymentId = firstPaymentId;
    const request = signedEvent(
      { payment: { entity: paymentEntity({ order_id: null }) } },
      "evt_null_order_known_payment",
    );

    await h.service.receiveWebhook(request.rawBody, request.signature, request.eventId);

    expect(h.payment.status).toBe("FAILED");
    expect(h.webhookEvents.get(request.eventId)?.status).toBe("PROCESSED");
  });
});

describe("checkout verification and reconciliation", () => {
  it("keeps a late captured payment in review when the original inventory hold expired", async () => {
    const h = createHarness();
    h.payment.status = "REVIEW_REQUIRED";
    h.payment.providerPaymentId = firstPaymentId;
    h.booking.status = "PAYMENT_REVIEW_REQUIRED";
    h.hold.status = "RELEASED";
    h.hold.expiresAt = new Date("2020-01-01T00:00:00.000Z");
    provider.fetch.mockResolvedValue(paymentEntity({ status: "captured", captured: true }));

    const result = await h.service.reviewAdminPayment(
      adminActor,
      paymentRowId,
      "Verify late provider capture against released inventory",
    );

    expect(result).toMatchObject({
      decision: "hold_unavailable",
      paymentStatus: "CAPTURED",
      bookingStatus: "PAYMENT_REVIEW_REQUIRED",
    });
    expect(h.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
    expect(h.tx.inventoryDay.updateMany).not.toHaveBeenCalled();
  });

  it("reconciles a reviewed capture only while its original hold and inventory remain active", async () => {
    const h = createHarness();
    h.payment.status = "REVIEW_REQUIRED";
    h.payment.providerPaymentId = firstPaymentId;
    h.booking.status = "PAYMENT_REVIEW_REQUIRED";
    provider.fetch.mockResolvedValue(paymentEntity({ status: "captured", captured: true }));

    const result = await h.service.reviewAdminPayment(
      adminActor,
      paymentRowId,
      "Recheck captured payment and active inventory hold",
    );

    expect(result).toMatchObject({
      decision: "confirmed_with_active_hold",
      paymentStatus: "CAPTURED",
      bookingStatus: "CONFIRMED",
    });
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
  });

  it("verifies a captured owner-approved checkout during the payment window", async () => {
    const h = createHarness();
    h.booking.mode = "OWNER_APPROVAL";
    h.booking.paymentDeadline = new Date("2099-01-01T00:00:00.000Z");
    provider.fetch.mockResolvedValue(paymentEntity({ status: "captured", captured: true }));

    const result = await h.service.verifyCheckout(actor, {
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: firstPaymentId,
      razorpay_signature: checkoutSignature(orderId, firstPaymentId, checkoutSecret),
    });

    expect(result).toMatchObject({
      verified: true,
      paymentStatus: "captured",
      bookingStatus: "CONFIRMED",
    });
    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
  });

  it("persists a provider-reported failure without confirming the booking", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity());

    const result = await h.service.reconcilePaymentAttempt(actor, bookingId, firstPaymentId);

    expect(result).toMatchObject({
      verified: true,
      paymentStatus: "failed",
      bookingStatus: "PAYMENT_PENDING",
    });
    expect(h.payment.status).toBe("FAILED");
    expect(h.booking.status).toBe("PAYMENT_PENDING");
  });

  it("persists a verified failure returned by checkout verification", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity());

    const result = await h.service.verifyCheckout(actor, {
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: firstPaymentId,
      razorpay_signature: checkoutSignature(orderId, firstPaymentId, checkoutSecret),
    });

    expect(result.paymentStatus).toBe("failed");
    expect(h.payment.status).toBe("FAILED");
    expect(h.booking.status).toBe("PAYMENT_PENDING");
  });

  it("accepts order_id-null payments only when the provider confirms them in the order attempts", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity({ order_id: null }));
    provider.fetchPayments.mockResolvedValue({
      items: [{ id: firstPaymentId, order_id: orderId }],
    });

    await h.service.reconcilePaymentAttempt(actor, bookingId, firstPaymentId);

    expect(provider.fetchPayments).toHaveBeenCalledWith(orderId);
    expect(h.payment.status).toBe("FAILED");
  });

  it("rejects provider payments from a different order without changing local state", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity({ order_id: "order_different" }));

    await expect(
      h.service.reconcilePaymentAttempt(actor, bookingId, firstPaymentId),
    ).rejects.toMatchObject({ status: 401 });
    expect(h.payment.status).toBe("CREATED");
  });

  it("sends a provider amount mismatch to review", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity({ amount: 5000 }));

    const result = await h.service.reconcilePaymentAttempt(actor, bookingId, firstPaymentId);

    expect(result).toMatchObject({
      paymentStatus: "review_required",
      bookingStatus: "PAYMENT_REVIEW_REQUIRED",
    });
    expect(h.payment.status).toBe("REVIEW_REQUIRED");
  });

  it("sends a provider currency mismatch to review", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity({ currency: "USD" }));

    const result = await h.service.reconcilePaymentAttempt(actor, bookingId, firstPaymentId);

    expect(result).toMatchObject({
      paymentStatus: "review_required",
      bookingStatus: "PAYMENT_REVIEW_REQUIRED",
    });
    expect(h.payment.status).toBe("REVIEW_REQUIRED");
  });

  it("verifies the checkout signature and captures an actually captured provider payment once", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity({ status: "captured", captured: true }));
    const input = {
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: firstPaymentId,
      razorpay_signature: checkoutSignature(orderId, firstPaymentId, checkoutSecret),
    };

    await h.service.verifyCheckout(actor, input);
    await h.service.verifyCheckout(actor, input);

    expect(h.payment.status).toBe("CAPTURED");
    expect(h.booking.status).toBe("CONFIRMED");
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
  });

  it("does not persist provider state for invalid checkout signatures or mismatched order IDs", async () => {
    const h = createHarness();
    const valid = checkoutSignature(orderId, firstPaymentId, checkoutSecret);
    await expect(
      h.service.verifyCheckout(actor, {
        bookingId,
        razorpay_order_id: orderId,
        razorpay_payment_id: firstPaymentId,
        razorpay_signature: "0".repeat(64),
      }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      h.service.verifyCheckout(actor, {
        bookingId,
        razorpay_order_id: "order_other_123",
        razorpay_payment_id: firstPaymentId,
        razorpay_signature: valid,
      }),
    ).rejects.toMatchObject({ status: 401 });

    expect(provider.fetch).not.toHaveBeenCalled();
    expect(h.payment.status).toBe("CREATED");
  });

  it("persists verified authorization without marking it captured", async () => {
    const h = createHarness();
    provider.fetch.mockResolvedValue(paymentEntity({ status: "authorized" }));
    const result = await h.service.verifyCheckout(actor, {
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: firstPaymentId,
      razorpay_signature: checkoutSignature(orderId, firstPaymentId, checkoutSecret),
    });

    expect(result.paymentStatus).toBe("authorized");
    expect(h.payment.status).toBe("AUTHORIZED");
    expect(h.booking.status).toBe("PAYMENT_PENDING");
  });
});
