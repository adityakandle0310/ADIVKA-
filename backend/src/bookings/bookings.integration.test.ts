import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { AuditService } from "../common/audit.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { BookingsService } from "./bookings.service.js";

const enabled = process.env.RUN_DB_INTEGRATION === "true";
const prisma = enabled ? new PrismaService() : undefined;
const service = prisma ? new BookingsService(prisma, new AuditService(prisma)) : undefined;
const guestId = "11111111-1111-4111-8111-111111111111";
const roomTypeId = "44444444-4444-4444-8444-444444444444";
const keyPrefix = `oversell-test-${randomUUID()}`;

describe.skipIf(!enabled)(
  "booking inventory concurrency (isolated PostgreSQL test database required)",
  () => {
    it("allows at most one request to reserve a single remaining room", async () => {
      const databaseName = process.env.DATABASE_URL
        ? new URL(process.env.DATABASE_URL).pathname.toLowerCase()
        : "";
      if (
        !prisma ||
        !service ||
        !databaseName
          .split("/")
          .some((part) => part === "test" || part.endsWith("_test") || part.endsWith("-test"))
      ) {
        throw new Error(
          "Set DATABASE_URL to a dedicated disposable test database and RUN_DB_INTEGRATION=true.",
        );
      }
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
      const databaseName = process.env.DATABASE_URL
        ? new URL(process.env.DATABASE_URL).pathname.toLowerCase()
        : "";

      if (
        !prisma ||
        !service ||
        !databaseName
          .split("/")
          .some((part) => part === "test" || part.endsWith("_test") || part.endsWith("-test"))
      ) {
        throw new Error(
          "Set DATABASE_URL to a dedicated disposable test database and RUN_DB_INTEGRATION=true.",
        );
      }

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
  },
);

afterAll(async () => {
  await prisma?.$disconnect();
});
