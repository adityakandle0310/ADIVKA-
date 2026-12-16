import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { AuditService } from "../common/audit.service.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { BookingsService } from "../bookings/bookings.service.js";
import type { PaymentsService as PaymentsServiceType } from "./payments.service.js";

const provider = vi.hoisted(() => ({
  payment: vi.fn(),
  refund: vi.fn(),
  fetchRefund: vi.fn(),
  fetchRefunds: vi.fn(),
}));

vi.mock("razorpay", () => ({
  default: class RazorpayMock {
    api = { rq: { defaults: { headers: { common: {} as Record<string, string> } } } };
    payments = {
      fetch: provider.payment,
      refund: provider.refund,
      fetchRefund: provider.fetchRefund,
      fetchMultipleRefund: provider.fetchRefunds,
    };
  },
}));

vi.mock("../config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      RAZORPAY_KEY_ID: "rzp_test_integration_mock",
      RAZORPAY_KEY_SECRET: "integration-secret-is-mocked",
      RAZORPAY_WEBHOOK_SECRET: "integration-webhook-is-mocked",
    },
  };
});

const enabled = process.env.RUN_DB_INTEGRATION === "true";
const prisma = enabled ? new PrismaService() : undefined;
const guestId = "11111111-1111-4111-8111-111111111111";
const roomTypeId = "44444444-4444-4444-8444-444444444444";
const keyPrefix = `refund-balance-test-${randomUUID()}`;
const providerPaymentId = `pay_test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
const providerOrderId = `order_test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
let PaymentsService: typeof PaymentsServiceType;

function requireAdivkaTestDatabase(): void {
  let databaseUrl: URL;
  try {
    databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  } catch {
    throw new Error(
      "Set DATABASE_URL to the local adivka_test database before enabling integration tests.",
    );
  }
  const databaseName = databaseUrl.pathname.slice(1).toLowerCase();
  const localHost = ["127.0.0.1", "localhost", "::1"].includes(databaseUrl.hostname);
  if (!enabled || databaseName !== "adivka_test" || !localHost)
    throw new Error("Payment/refund integration tests may run only against adivka_test.");
}

async function findAvailableNight(database: PrismaService) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  // Booking integration cases choose the earliest available seeded night. Use the far end
  // of the inventory horizon so parallel Vitest workers never mutate the same inventory row.
  for (let offset = 159; offset >= 10; offset -= 1) {
    const date = new Date(today.getTime() + offset * 86_400_000);
    const inventory = await database.inventoryDay.findUnique({
      where: { roomTypeId_date: { roomTypeId, date } },
    });
    if (inventory && inventory.reservedUnits === 0 && inventory.heldUnits === 0)
      return { date, inventory };
  }
  throw new Error("No unreserved seeded inventory night is available for the refund test.");
}

async function cleanupFixture(
  database: PrismaService,
  bookingId: string,
  targetDate: Date,
  originalInventory: {
    totalUnits: number;
    reservedUnits: number;
    heldUnits: number;
    version: number;
  },
) {
  const booking = await database.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      hold: { select: { id: true, status: true, lines: true } },
      payment: { select: { id: true } },
    },
  });
  if (!booking) return;
  const refunds = await database.refund.findMany({ where: { bookingId }, select: { id: true } });
  const refundIds = refunds.map((refund) => refund.id);
  await database.auditLog.deleteMany({
    where: {
      OR: [
        { resourceId: bookingId },
        ...(booking.payment ? [{ resourceId: booking.payment.id }] : []),
        { resourceId: { in: refundIds } },
      ],
    },
  });
  await database.notification.deleteMany({
    where: {
      OR: [
        { idempotencyKey: { startsWith: `${bookingId}:` } },
        ...refundIds.map((id) => ({ idempotencyKey: { startsWith: `${id}:` } })),
      ],
    },
  });
  await database.refund.deleteMany({ where: { bookingId } });
  if (booking.hold?.status === "ACTIVE") {
    for (const line of booking.hold.lines) {
      await database.inventoryDay.update({
        where: { roomTypeId_date: { roomTypeId: line.roomTypeId, date: line.date } },
        data: { heldUnits: { decrement: line.units } },
      });
    }
  }
  await database.inventoryHold.deleteMany({ where: { bookingId } });
  await database.bookingCommissionSnapshot.deleteMany({ where: { bookingId } });
  await database.payment.deleteMany({ where: { bookingId } });
  await database.booking.delete({ where: { id: bookingId } });
  await database.inventoryDay.update({
    where: { roomTypeId_date: { roomTypeId, date: targetDate } },
    data: originalInventory,
  });
}

describe.skipIf(!enabled)(
  "Razorpay refund balance concurrency (isolated PostgreSQL required)",
  () => {
    it("serializes simultaneous refunds and never reserves more than the captured amount", async () => {
      requireAdivkaTestDatabase();
      if (!prisma) throw new Error("PostgreSQL integration client is unavailable.");

      const module = await import("./payments.service.js");
      PaymentsService = module.PaymentsService;
      const service = new PaymentsService(prisma, new AuditService(prisma));
      const bookingService = new BookingsService(prisma, new AuditService(prisma));
      const property = await prisma.property.findUnique({
        where: { slug: "adivka-development-stay-mumbai" },
      });
      const adminUser = await prisma.user.findFirst({
        where: { role: "ADMIN" },
        select: { id: true },
      });
      if (!property || !adminUser)
        throw new Error("Run the seed against adivka_test before the refund integration test.");

      const { date, inventory } = await findAvailableNight(prisma);
      const originalInventory = {
        totalUnits: inventory.totalUnits,
        reservedUnits: inventory.reservedUnits,
        heldUnits: inventory.heldUnits,
        version: inventory.version,
      };
      const keys = [`${keyPrefix}-a`, `${keyPrefix}-b`];
      let bookingId: string | undefined;
      try {
        const created = await bookingService.create(
          { id: guestId, role: "GUEST", ownerProfileId: null },
          {
            propertyId: property.id,
            roomTypeId,
            checkIn: date.toISOString().slice(0, 10),
            checkOut: new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10),
            guestCount: 2,
            roomCount: 1,
          },
          keys[0],
        );
        bookingId = created.id;
        const payment = await prisma.payment.findUniqueOrThrow({ where: { bookingId } });
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            providerOrderId,
            providerPaymentId,
            status: "CAPTURED",
            capturedAt: new Date(),
          },
        });

        provider.payment.mockResolvedValue({
          id: providerPaymentId,
          order_id: providerOrderId,
          amount: Number(payment.amountMinor),
          currency: payment.currency,
          status: "captured",
          captured: true,
        });
        provider.refund.mockImplementation(
          async (id: string, body: { amount: number; receipt: string }) => ({
            id: `rfnd_test_${randomUUID().replaceAll("-", "").slice(0, 16)}`,
            payment_id: id,
            amount: body.amount,
            currency: payment.currency,
            receipt: body.receipt,
            status: "pending",
          }),
        );
        provider.fetchRefund.mockImplementation(async (_paymentId: string, refundId: string) => ({
          id: refundId,
          payment_id: providerPaymentId,
          amount: Number(payment.amountMinor),
          currency: payment.currency,
          status: "pending",
        }));

        const actor: AuthenticatedActor = { id: adminUser.id, role: "ADMIN", ownerProfileId: null };
        const attempts = await Promise.allSettled(
          keys.map((idempotencyKey) =>
            service.createAdminRefund(
              actor,
              payment.id,
              { reason: "Concurrent isolated refund integration test" },
              idempotencyKey,
            ),
          ),
        );
        const rejectedReasons = attempts
          .filter((attempt): attempt is PromiseRejectedResult => attempt.status === "rejected")
          .map(({ reason }) => (reason instanceof Error ? reason.message : String(reason)));
        expect(
          attempts.filter((attempt) => attempt.status === "fulfilled"),
          `Concurrent refund attempts rejected: ${rejectedReasons.join("; ")}`,
        ).toHaveLength(1);
        expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);

        const persisted = await prisma.refund.findMany({
          where: {
            paymentId: payment.id,
            status: { in: ["REQUESTED", "PENDING_REVIEW", "SUBMITTED", "PROCESSED"] },
          },
        });
        const reserved = persisted.reduce((sum, refund) => sum + refund.amountMinor, 0n);
        expect(reserved).toBeLessThanOrEqual(payment.amountMinor);
        expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject(
          {
            status: "REFUND_PENDING",
          },
        );
        expect(provider.refund).toHaveBeenCalledTimes(1);
      } finally {
        if (bookingId) await cleanupFixture(prisma, bookingId, date, originalInventory);
        else
          await prisma.inventoryDay.update({
            where: { roomTypeId_date: { roomTypeId, date } },
            data: originalInventory,
          });
      }
    });
  },
);

afterAll(async () => {
  await prisma?.$disconnect();
});
