import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { AuditService } from "../common/audit.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { expireDueBookingHolds } from "./booking-expiry.js";
import { BookingsService } from "./bookings.service.js";

const enabled = process.env.RUN_DB_INTEGRATION === "true";
const prisma = enabled ? new PrismaService() : undefined;
const service = prisma ? new BookingsService(prisma, new AuditService(prisma)) : undefined;
const guestId = "11111111-1111-4111-8111-111111111111";
const roomTypeId = "44444444-4444-4444-8444-444444444444";
const keyPrefix = `oversell-test-${randomUUID()}`;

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
    throw new Error("Database integration tests may run only against adivka_test.");
}

async function findAvailableNight(database: PrismaService) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let offset = 10; offset < 160; offset += 1) {
    const date = new Date(today.getTime() + offset * 86_400_000);
    const inventory = await database.inventoryDay.findUnique({
      where: { roomTypeId_date: { roomTypeId, date } },
    });
    if (inventory && inventory.reservedUnits === 0 && inventory.heldUnits === 0)
      return { date, inventory };
  }
  throw new Error("No unreserved seeded inventory night is available for the check.");
}

async function removeTestBookings(
  database: PrismaService,
  guestId: string,
  keys: string[],
  roomDate: Date,
  originalInventory: {
    totalUnits: number;
    reservedUnits: number;
    heldUnits: number;
    version: number;
  },
) {
  const bookings = await database.booking.findMany({
    where: { guestId, idempotencyKey: { in: keys } },
    select: { id: true, hold: { select: { id: true, status: true, lines: true } } },
  });
  for (const booking of bookings) {
    if (booking.hold?.status === "ACTIVE") {
      for (const line of booking.hold.lines) {
        await database.inventoryDay.update({
          where: { roomTypeId_date: { roomTypeId: line.roomTypeId, date: line.date } },
          data: { heldUnits: { decrement: line.units } },
        });
      }
    }
    await database.notification.deleteMany({
      where: { idempotencyKey: { startsWith: `${booking.id}:` } },
    });
    await database.inventoryHold.deleteMany({ where: { bookingId: booking.id } });
    await database.bookingCommissionSnapshot.deleteMany({ where: { bookingId: booking.id } });
    await database.payment.deleteMany({ where: { bookingId: booking.id } });
    await database.auditLog.deleteMany({ where: { resourceId: booking.id } });
    await database.booking.delete({ where: { id: booking.id } });
  }
  await database.inventoryDay.update({
    where: { roomTypeId_date: { roomTypeId, date: roomDate } },
    data: originalInventory,
  });
}

describe.skipIf(!enabled)(
  "booking inventory concurrency (isolated PostgreSQL test database required)",
  () => {
    it("allows at most one request to reserve a single remaining room", async () => {
      requireAdivkaTestDatabase();
      if (!prisma || !service) throw new Error("PostgreSQL integration client is unavailable.");
      const property = await prisma.property.findUnique({
        where: { slug: "adivka-development-stay-mumbai" },
      });
      if (!property) throw new Error("Run pnpm db:seed against the isolated test database first.");
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      let target: Date | undefined;
      let original:
        | { totalUnits: number; reservedUnits: number; heldUnits: number; version: number }
        | undefined;
      for (let offset = 10; offset < 160; offset += 1) {
        const candidate = new Date(today.getTime() + offset * 86_400_000);
        const inventory = await prisma.inventoryDay.findUnique({
          where: { roomTypeId_date: { roomTypeId, date: candidate } },
        });
        if (inventory && inventory.reservedUnits === 0 && inventory.heldUnits === 0) {
          target = candidate;
          original = {
            totalUnits: inventory.totalUnits,
            reservedUnits: inventory.reservedUnits,
            heldUnits: inventory.heldUnits,
            version: inventory.version,
          };
          break;
        }
      }
      if (!target || !original)
        throw new Error(
          "No unreserved seeded inventory night is available for the concurrency check.",
        );

      const date = target.toISOString().slice(0, 10);
      await prisma.inventoryDay.update({
        where: { roomTypeId_date: { roomTypeId, date: target } },
        data: { totalUnits: 1, heldUnits: 0, reservedUnits: 0 },
      });
      const keys = [`${keyPrefix}-a`, `${keyPrefix}-b`];
      try {
        const attempts = await Promise.allSettled(
          keys.map((idempotencyKey) =>
            service.create(
              { id: guestId, role: "GUEST", ownerProfileId: null },
              {
                propertyId: property.id,
                roomTypeId,
                checkIn: date,
                checkOut: new Date(target!.getTime() + 86_400_000).toISOString().slice(0, 10),
                guestCount: 2,
                roomCount: 1,
              },
              idempotencyKey,
            ),
          ),
        );
        const fulfilled = attempts.filter((attempt) => attempt.status === "fulfilled");
        expect(fulfilled).toHaveLength(1);
        const failed = attempts.filter((attempt) => attempt.status === "rejected");
        expect(failed).toHaveLength(1);
        const inventory = await prisma.inventoryDay.findUniqueOrThrow({
          where: { roomTypeId_date: { roomTypeId, date: target } },
        });
        expect(inventory.heldUnits + inventory.reservedUnits).toBeLessThanOrEqual(
          inventory.totalUnits,
        );
      } finally {
        const testBookings = await prisma.booking.findMany({
          where: { guestId, idempotencyKey: { in: keys } },
          select: { id: true, hold: { select: { id: true, status: true, lines: true } } },
        });
        for (const booking of testBookings) {
          if (booking.hold?.status === "ACTIVE") {
            for (const line of booking.hold.lines) {
              await prisma.inventoryDay.update({
                where: { roomTypeId_date: { roomTypeId: line.roomTypeId, date: line.date } },
                data: { heldUnits: { decrement: line.units } },
              });
            }
          }
          await prisma.notification.deleteMany({
            where: { idempotencyKey: { startsWith: `${booking.id}:` } },
          });
          await prisma.inventoryHold.deleteMany({ where: { bookingId: booking.id } });
          await prisma.bookingCommissionSnapshot.deleteMany({ where: { bookingId: booking.id } });
          await prisma.payment.deleteMany({ where: { bookingId: booking.id } });
          await prisma.auditLog.deleteMany({ where: { resourceId: booking.id } });
          await prisma.booking.delete({ where: { id: booking.id } });
        }
        await prisma.inventoryDay.update({
          where: { roomTypeId_date: { roomTypeId, date: target } },
          data: original,
        });
      }
    }, 30_000);
    it("rejects a booking when inventory is exhausted and leaves no reservation behind", async () => {
      requireAdivkaTestDatabase();
      if (!prisma || !service) throw new Error("PostgreSQL integration client is unavailable.");

      const property = await prisma.property.findUnique({
        where: { slug: "adivka-development-stay-mumbai" },
      });

      if (!property) {
        throw new Error("Run pnpm db:seed against the isolated test database first.");
      }

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      let target: Date | undefined;
      let original:
        | {
            totalUnits: number;
            reservedUnits: number;
            heldUnits: number;
            version: number;
          }
        | undefined;

      for (let offset = 10; offset < 160; offset += 1) {
        const candidate = new Date(today.getTime() + offset * 86_400_000);

        const inventory = await prisma.inventoryDay.findUnique({
          where: {
            roomTypeId_date: { roomTypeId, date: candidate },
          },
        });

        if (
          inventory &&
          inventory.totalUnits > 0 &&
          inventory.reservedUnits === 0 &&
          inventory.heldUnits === 0
        ) {
          target = candidate;
          original = {
            totalUnits: inventory.totalUnits,
            reservedUnits: inventory.reservedUnits,
            heldUnits: inventory.heldUnits,
            version: inventory.version,
          };
          break;
        }
      }

      if (!target || !original) {
        throw new Error(
          "No suitable seeded inventory night is available for the exhausted-inventory check.",
        );
      }

      const date = target.toISOString().slice(0, 10);
      const idempotencyKey = `${keyPrefix}-sold-out`;

      await prisma.inventoryDay.update({
        where: { roomTypeId_date: { roomTypeId, date: target } },
        data: {
          totalUnits: 0,
          heldUnits: 0,
          reservedUnits: 0,
        },
      });

      try {
        await expect(
          service.create(
            { id: guestId, role: "GUEST", ownerProfileId: null },
            {
              propertyId: property.id,
              roomTypeId,
              checkIn: date,
              checkOut: new Date(target.getTime() + 86_400_000).toISOString().slice(0, 10),
              guestCount: 2,
              roomCount: 1,
            },
            idempotencyKey,
          ),
        ).rejects.toThrow("Selected rooms are not available for every night.");

        const inventory = await prisma.inventoryDay.findUniqueOrThrow({
          where: { roomTypeId_date: { roomTypeId, date: target } },
        });

        expect(inventory.totalUnits).toBe(0);
        expect(inventory.heldUnits).toBe(0);
        expect(inventory.reservedUnits).toBe(0);

        const bookingCount = await prisma.booking.count({
          where: { guestId, idempotencyKey },
        });

        expect(bookingCount).toBe(0);
      } finally {
        const testBookings = await prisma.booking.findMany({
          where: { guestId, idempotencyKey },
          select: {
            id: true,
            hold: {
              select: { id: true, status: true, lines: true },
            },
          },
        });

        for (const booking of testBookings) {
          if (booking.hold?.status === "ACTIVE") {
            for (const line of booking.hold.lines) {
              await prisma.inventoryDay.update({
                where: {
                  roomTypeId_date: {
                    roomTypeId: line.roomTypeId,
                    date: line.date,
                  },
                },
                data: {
                  heldUnits: { decrement: line.units },
                },
              });
            }
          }

          await prisma.notification.deleteMany({
            where: { idempotencyKey: { startsWith: `${booking.id}:` } },
          });

          await prisma.inventoryHold.deleteMany({
            where: { bookingId: booking.id },
          });
          await prisma.bookingCommissionSnapshot.deleteMany({
            where: { bookingId: booking.id },
          });
          await prisma.payment.deleteMany({
            where: { bookingId: booking.id },
          });
          await prisma.auditLog.deleteMany({
            where: { resourceId: booking.id },
          });
          await prisma.booking.delete({
            where: { id: booking.id },
          });
        }

        await prisma.inventoryDay.update({
          where: { roomTypeId_date: { roomTypeId, date: target } },
          data: original,
        });
      }
    }, 30_000);

    it("reserves an owner-approval request, approves it, and expires payment exactly once", async () => {
      requireAdivkaTestDatabase();
      if (!prisma || !service) throw new Error("PostgreSQL integration client is unavailable.");
      const property = await prisma.property.findUnique({
        where: { slug: "adivka-development-stay-mumbai" },
      });
      if (!property) throw new Error("Run the development seed against adivka_test first.");
      const { date, inventory } = await findAvailableNight(prisma);
      const originalInventory = {
        totalUnits: inventory.totalUnits,
        reservedUnits: inventory.reservedUnits,
        heldUnits: inventory.heldUnits,
        version: inventory.version,
      };
      const keys = [`${keyPrefix}-approval-flow`];
      const checkIn = date.toISOString().slice(0, 10);
      const checkOut = new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10);

      try {
        await prisma.property.update({
          where: { id: property.id },
          data: { bookingMode: "OWNER_APPROVAL" },
        });
        await prisma.inventoryDay.update({
          where: { roomTypeId_date: { roomTypeId, date } },
          data: { totalUnits: 1, heldUnits: 0, reservedUnits: 0 },
        });
        const created = await service.create(
          { id: guestId, role: "GUEST", ownerProfileId: null },
          {
            propertyId: property.id,
            roomTypeId,
            checkIn,
            checkOut,
            guestCount: 2,
            roomCount: 1,
          },
          keys[0]!,
        );
        expect(created).toMatchObject({ mode: "OWNER_APPROVAL", status: "PENDING_OWNER_APPROVAL" });
        expect(created.payment).toBeNull();
        expect(new Date(created.approvalDeadline as Date).getTime() - Date.now()).toBeGreaterThan(
          2 * 60 * 60 * 1_000 - 2_000,
        );
        expect(
          new Date(created.approvalDeadline as Date).getTime() - Date.now(),
        ).toBeLessThanOrEqual(2 * 60 * 60 * 1_000);
        expect(
          await prisma.inventoryDay.findUniqueOrThrow({
            where: { roomTypeId_date: { roomTypeId, date } },
          }),
        ).toMatchObject({ heldUnits: 1, reservedUnits: 0, totalUnits: 1 });

        const owner = await prisma.ownerProfile.findUniqueOrThrow({
          where: { id: property.ownerProfileId },
        });
        const approved = await service.approveOwnerRequest(
          { id: owner.userId, role: "OWNER", ownerProfileId: owner.id },
          created.id as string,
        );
        expect(approved.status).toBe("PAYMENT_PENDING");
        expect(
          new Date(approved.paymentDeadline as Date).getTime() - Date.now(),
        ).toBeLessThanOrEqual(15 * 60 * 1_000);
        expect(new Date(approved.paymentDeadline as Date).getTime() - Date.now()).toBeGreaterThan(
          15 * 60 * 1_000 - 2_000,
        );
        expect(
          await prisma.payment.findUnique({ where: { bookingId: created.id as string } }),
        ).toMatchObject({ status: "CREATED" });

        const expired = new Date(Date.now() - 1_000);
        await prisma.booking.update({
          where: { id: created.id as string },
          data: { paymentDeadline: expired },
        });
        await prisma.inventoryHold.update({
          where: { bookingId: created.id as string },
          data: { expiresAt: expired },
        });
        expect(await expireDueBookingHolds(prisma, new Date())).toEqual({
          ownerApprovalExpired: 0,
          paymentWindowExpired: 1,
        });
        expect(await expireDueBookingHolds(prisma, new Date(Date.now() + 5_000))).toEqual({
          ownerApprovalExpired: 0,
          paymentWindowExpired: 0,
        });
        expect(
          await prisma.booking.findUnique({ where: { id: created.id as string } }),
        ).toMatchObject({
          status: "EXPIRED",
        });
        expect(
          await prisma.payment.findUnique({ where: { bookingId: created.id as string } }),
        ).toMatchObject({
          status: "EXPIRED",
        });
        expect(
          await prisma.inventoryDay.findUniqueOrThrow({
            where: { roomTypeId_date: { roomTypeId, date } },
          }),
        ).toMatchObject({ heldUnits: 0, reservedUnits: 0, totalUnits: 1 });
      } finally {
        await removeTestBookings(prisma, guestId, keys, date, originalInventory);
        await prisma.property.update({
          where: { id: property.id },
          data: { bookingMode: property.bookingMode },
        });
      }
    }, 30_000);

    it("rejects an owner request and releases its inventory once", async () => {
      requireAdivkaTestDatabase();
      if (!prisma || !service) throw new Error("PostgreSQL integration client is unavailable.");
      const property = await prisma.property.findUnique({
        where: { slug: "adivka-development-stay-mumbai" },
      });
      if (!property) throw new Error("Run the development seed against adivka_test first.");
      const { date, inventory } = await findAvailableNight(prisma);
      const originalInventory = {
        totalUnits: inventory.totalUnits,
        reservedUnits: inventory.reservedUnits,
        heldUnits: inventory.heldUnits,
        version: inventory.version,
      };
      const keys = [`${keyPrefix}-reject`];
      const checkIn = date.toISOString().slice(0, 10);
      const checkOut = new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10);

      try {
        await prisma.property.update({
          where: { id: property.id },
          data: { bookingMode: "OWNER_APPROVAL" },
        });
        await prisma.inventoryDay.update({
          where: { roomTypeId_date: { roomTypeId, date } },
          data: { totalUnits: 1, heldUnits: 0, reservedUnits: 0 },
        });
        const created = await service.create(
          { id: guestId, role: "GUEST", ownerProfileId: null },
          {
            propertyId: property.id,
            roomTypeId,
            checkIn,
            checkOut,
            guestCount: 2,
            roomCount: 1,
          },
          keys[0]!,
        );
        const owner = await prisma.ownerProfile.findUniqueOrThrow({
          where: { id: property.ownerProfileId },
        });
        const actor = { id: owner.userId, role: "OWNER" as const, ownerProfileId: owner.id };
        await expect(
          service.rejectOwnerRequest(actor, created.id as string),
        ).resolves.toMatchObject({
          status: "REJECTED",
        });
        await expect(
          service.rejectOwnerRequest(actor, created.id as string),
        ).resolves.toMatchObject({
          status: "REJECTED",
        });
        expect(
          await prisma.inventoryDay.findUniqueOrThrow({
            where: { roomTypeId_date: { roomTypeId, date } },
          }),
        ).toMatchObject({ heldUnits: 0, reservedUnits: 0, totalUnits: 1 });
      } finally {
        await removeTestBookings(prisma, guestId, keys, date, originalInventory);
        await prisma.property.update({
          where: { id: property.id },
          data: { bookingMode: property.bookingMode },
        });
      }
    }, 30_000);

    it("allows only one simultaneous owner-approval request to hold the last room", async () => {
      requireAdivkaTestDatabase();
      if (!prisma || !service) throw new Error("PostgreSQL integration client is unavailable.");
      const property = await prisma.property.findUnique({
        where: { slug: "adivka-development-stay-mumbai" },
      });
      if (!property) throw new Error("Run the development seed against adivka_test first.");
      const { date, inventory } = await findAvailableNight(prisma);
      const originalInventory = {
        totalUnits: inventory.totalUnits,
        reservedUnits: inventory.reservedUnits,
        heldUnits: inventory.heldUnits,
        version: inventory.version,
      };
      const keys = [`${keyPrefix}-approval-a`, `${keyPrefix}-approval-b`];
      const checkIn = date.toISOString().slice(0, 10);
      const checkOut = new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10);

      try {
        await prisma.property.update({
          where: { id: property.id },
          data: { bookingMode: "OWNER_APPROVAL" },
        });
        await prisma.inventoryDay.update({
          where: { roomTypeId_date: { roomTypeId, date } },
          data: { totalUnits: 1, heldUnits: 0, reservedUnits: 0 },
        });
        const results = await Promise.allSettled(
          keys.map((idempotencyKey) =>
            service.create(
              { id: guestId, role: "GUEST", ownerProfileId: null },
              {
                propertyId: property.id,
                roomTypeId,
                checkIn,
                checkOut,
                guestCount: 2,
                roomCount: 1,
              },
              idempotencyKey,
            ),
          ),
        );
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
        expect(
          await prisma.inventoryDay.findUniqueOrThrow({
            where: { roomTypeId_date: { roomTypeId, date } },
          }),
        ).toMatchObject({ heldUnits: 1, reservedUnits: 0, totalUnits: 1 });
      } finally {
        await removeTestBookings(prisma, guestId, keys, date, originalInventory);
        await prisma.property.update({
          where: { id: property.id },
          data: { bookingMode: property.bookingMode },
        });
      }
    }, 30_000);
  },
);

afterAll(async () => {
  await prisma?.$disconnect();
});
