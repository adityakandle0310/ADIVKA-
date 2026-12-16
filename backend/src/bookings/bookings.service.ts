import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { Prisma, UserRole } from "../generated/prisma/client.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import { AuditService } from "../common/audit.service.js";
import { env } from "../config/env.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { CreateBookingInput } from "./booking.schemas.js";
import { bookingNotificationRecipients } from "../notifications/booking-notification.js";
import {
  isDeadlineOpen,
  ownerApprovalDeadline,
  ownerPaymentDeadline,
} from "./booking-deadlines.js";

const DAY_MS = 86_400_000;

function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function nightsBetween(checkIn: string, checkOut: string): Date[] {
  const dates: Date[] = [];
  const from = utcDate(checkIn);
  const to = utcDate(checkOut);
  for (let current = from; current < to; current = new Date(current.getTime() + DAY_MS))
    dates.push(new Date(current));
  return dates;
}

function isRetryableSerializationFailure(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(actor: AuthenticatedActor, input: CreateBookingInput, idempotencyKey: string) {
    if (actor.role !== UserRole.GUEST)
      throw new ForbiddenException("Only guest accounts can create bookings.");
    const existing = await this.prisma.booking.findUnique({
      where: { guestId_idempotencyKey: { guestId: actor.id, idempotencyKey } },
      include: { lines: true, payment: true, hold: true, commissionSnapshot: true },
    });
    if (existing) return this.serializeBooking(existing);

    const checkIn = utcDate(input.checkIn);
    const checkOut = utcDate(input.checkOut);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if (checkIn < today) throw new ConflictException("Check-in date must be today or later.");
    const nights = nightsBetween(input.checkIn, input.checkOut);
    if (nights.length < 1 || nights.length > 30)
      throw new ConflictException("A booking must be between 1 and 30 nights.");

    const [property, roomType] = await Promise.all([
      this.prisma.property.findFirst({
        where: { id: input.propertyId, status: "APPROVED" },
        include: {
          policies: { include: { cancellationRules: { orderBy: { sortOrder: "asc" } } } },
        },
      }),
      this.prisma.roomType.findFirst({
        where: { id: input.roomTypeId, propertyId: input.propertyId, isActive: true },
      }),
    ]);
    if (!property || !roomType)
      throw new NotFoundException("The selected property or room is unavailable.");
    if (
      input.roomCount > roomType.maxRoomsPerBooking ||
      input.guestCount > roomType.maxGuests * input.roomCount
    ) {
      throw new ConflictException("The selected room count cannot accommodate this guest count.");
    }

    const now = new Date();
    const commissionRule = await this.prisma.commissionRule.findFirst({
      where: {
        isActive: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
      },
      orderBy: { effectiveFrom: "desc" },
    });
    if (!commissionRule) throw new ConflictException("No effective commission rule is configured.");

    const subtotalMinor = roomType.basePriceMinor * BigInt(nights.length) * BigInt(input.roomCount);
    const commissionMinor = (subtotalMinor * BigInt(commissionRule.rateBasisPoints)) / 10_000n;
    const reference = `ADV-${new Date().getUTCFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
    const requiresOwnerApproval = property.bookingMode === "OWNER_APPROVAL";
    const status = requiresOwnerApproval ? "PENDING_OWNER_APPROVAL" : "PAYMENT_PENDING";
    const approvalDeadline = requiresOwnerApproval ? ownerApprovalDeadline(now) : null;
    const paymentDeadline = requiresOwnerApproval
      ? null
      : new Date(now.getTime() + env.INVENTORY_HOLD_MINUTES * 60_000);
    const holdExpiresAt = approvalDeadline ?? paymentDeadline!;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const booking = await this.prisma.$transaction(
          async (tx) => {
            for (const date of nights) {
              const updated = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
              UPDATE "inventory_days"
              SET "heldUnits" = "heldUnits" + ${input.roomCount},
                  "version" = "version" + 1,
                  "updatedAt" = NOW()
              WHERE "roomTypeId" = ${roomType.id}::uuid
                AND "date" = ${date}::date
                AND "totalUnits" - "reservedUnits" - "heldUnits" >= ${input.roomCount}
              RETURNING "id"
            `);
              if (updated.length !== 1)
                throw new ConflictException("Selected rooms are not available for every night.");
            }

            const created = await tx.booking.create({
              data: {
                reference,
                guestId: actor.id,
                propertyId: property.id,
                mode: property.bookingMode,
                status,
                checkIn,
                checkOut,
                guestCount: input.guestCount,
                roomCount: input.roomCount,
                currency: roomType.currency,
                subtotalMinor,
                commissionRateBasisPoints: commissionRule.rateBasisPoints,
                commissionBasis: commissionRule.basis,
                commissionMinor,
                totalMinor: subtotalMinor,
                approvalDeadline,
                paymentDeadline,
                policySnapshot: property.policies
                  ? {
                      checkInFrom: property.policies.checkInFrom,
                      checkInUntil: property.policies.checkInUntil,
                      checkOutBy: property.policies.checkOutBy,
                      minimumGuestAge: property.policies.minimumGuestAge,
                      childrenAllowed: property.policies.childrenAllowed,
                      petsAllowed: property.policies.petsAllowed,
                      smokingAllowed: property.policies.smokingAllowed,
                      partiesAllowed: property.policies.partiesAllowed,
                      quietHoursStart: property.policies.quietHoursStart,
                      quietHoursEnd: property.policies.quietHoursEnd,
                      requiresGovernmentId: property.policies.requiresGovernmentId,
                      cancellationRules: property.policies.cancellationRules.map((rule) => ({
                        hoursBeforeCheckIn: rule.hoursBeforeCheckIn,
                        refundBasisPoints: rule.refundBasisPoints,
                      })),
                    }
                  : Prisma.JsonNull,
                idempotencyKey,
                lines: {
                  create: {
                    roomTypeId: roomType.id,
                    roomCount: input.roomCount,
                    nightlyRateMinor: roomType.basePriceMinor,
                    nights: nights.length,
                    lineTotalMinor: subtotalMinor,
                    roomSnapshot: {
                      name: roomType.name,
                      description: roomType.description,
                      maxGuests: roomType.maxGuests,
                      bedType: roomType.bedType,
                      bedCount: roomType.bedCount,
                      amenities: roomType.amenities,
                      currency: roomType.currency,
                    },
                  },
                },
                hold: {
                  create: {
                    expiresAt: holdExpiresAt,
                    lines: {
                      create: nights.map((date) => ({
                        roomTypeId: roomType.id,
                        date,
                        units: input.roomCount,
                      })),
                    },
                  },
                },
                ...(requiresOwnerApproval
                  ? {}
                  : {
                      payment: {
                        create: {
                          amountMinor: subtotalMinor,
                          currency: roomType.currency,
                          status: "CREATED",
                        },
                      },
                    }),
                commissionSnapshot: {
                  create: {
                    commissionRuleId: commissionRule.id,
                    ruleName: commissionRule.name,
                    ruleVersion: commissionRule.version,
                    rateBasisPoints: commissionRule.rateBasisPoints,
                    basis: commissionRule.basis,
                    basisAmountMinor: subtotalMinor,
                    commissionMinor,
                    currency: roomType.currency,
                  },
                },
                statusHistory: {
                  create: {
                    toStatus: status,
                    actorId: actor.id,
                    reason: requiresOwnerApproval
                      ? "Owner-approval booking request created."
                      : "Instant booking created; payment is due.",
                  },
                },
              },
              include: { lines: true, payment: true, hold: true, commissionSnapshot: true },
            });

            const owner = await tx.ownerProfile.findUnique({
              where: { id: property.ownerProfileId },
              select: { userId: true },
            });
            await tx.notification.createMany({
              data: bookingNotificationRecipients({
                bookingId: created.id,
                type: requiresOwnerApproval ? "OWNER_APPROVAL_REQUESTED" : "BOOKING_CREATED",
                guestId: actor.id,
                ownerUserId: owner?.userId ?? null,
                reference,
                propertyTitle: property.title,
                checkIn: input.checkIn,
                checkOut: input.checkOut,
                totalMinor: subtotalMinor.toString(),
                currency: roomType.currency,
                approvalDeadline: approvalDeadline?.toISOString(),
              }),
              skipDuplicates: true,
            });

            await tx.auditLog.create({
              data: {
                actorId: actor.id,
                action: "booking.created",
                resource: "booking",
                resourceId: created.id,
                metadata: { reference, roomCount: input.roomCount, nights: nights.length },
              },
            });
            return created;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );

        return this.serializeBooking(booking);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const idempotent = await this.prisma.booking.findUnique({
            where: { guestId_idempotencyKey: { guestId: actor.id, idempotencyKey } },
            include: { lines: true, payment: true, hold: true, commissionSnapshot: true },
          });
          if (idempotent) return this.serializeBooking(idempotent);
        }
        if (attempt < 2 && isRetryableSerializationFailure(error)) continue;
        throw error;
      }
    }
    throw new ConflictException("The booking could not be reserved. Please try again.");
  }

  async listMine(actor: AuthenticatedActor) {
    const bookings = await this.prisma.booking.findMany({
      where: { guestId: actor.id },
      orderBy: { createdAt: "desc" },
      include: {
        property: { include: { images: { orderBy: { sortOrder: "asc" }, take: 1 } } },
        lines: true,
        payment: true,
        hold: true,
      },
    });
    return bookings.map((booking) => ({
      id: booking.id,
      reference: booking.reference,
      status: booking.status,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      guestCount: booking.guestCount,
      roomCount: booking.roomCount,
      mode: booking.mode,
      approvalDeadline: booking.approvalDeadline,
      paymentDeadline: booking.paymentDeadline,
      totalMinor: booking.totalMinor.toString(),
      currency: booking.currency,
      paymentStatus: booking.payment?.status ?? null,
      holdExpiresAt: booking.hold?.expiresAt ?? null,
      property: {
        id: booking.property.id,
        slug: booking.property.slug,
        title: booking.property.title,
        city: booking.property.city,
        coverImage: booking.property.images[0]?.secureUrl ?? null,
      },
    }));
  }

  async findMine(actor: AuthenticatedActor, id: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id, guestId: actor.id },
      include: {
        property: true,
        lines: { include: { roomType: true } },
        payment: true,
        hold: { include: { lines: true } },
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!booking) throw new NotFoundException("Booking not found.");
    return this.serializeBooking(booking);
  }

  async cancel(actor: AuthenticatedActor, id: string, reason: string) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const booking = await tx.booking.findFirst({
          where: { id, guestId: actor.id },
          include: {
            hold: { include: { lines: true } },
            payment: true,
            property: { include: { ownerProfile: { select: { userId: true } } } },
          },
        });
        if (!booking) throw new NotFoundException("Booking not found.");
        if (
          booking.status !== "PAYMENT_PENDING" ||
          (booking.payment?.status !== "CREATED" && booking.payment?.status !== "FAILED")
        ) {
          throw new ConflictException(
            "A confirmed or paid booking cannot be cancelled until the cancellation and refund policy is approved.",
          );
        }
        await this.releaseHold(tx, booking.hold?.id);
        const updated = await tx.booking.update({ where: { id }, data: { status: "CANCELLED" } });
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: id,
            fromStatus: booking.status,
            toStatus: "CANCELLED",
            actorId: actor.id,
            reason,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "booking.cancelled_pre_payment",
            resource: "booking",
            resourceId: id,
          },
        });
        await tx.notification.createMany({
          data: bookingNotificationRecipients({
            bookingId: booking.id,
            type: "BOOKING_CANCELLED",
            guestId: booking.guestId,
            ownerUserId: booking.property.ownerProfile.userId,
            reference: booking.reference,
            propertyTitle: booking.property.title,
            checkIn: booking.checkIn.toISOString().slice(0, 10),
            checkOut: booking.checkOut.toISOString().slice(0, 10),
            totalMinor: booking.totalMinor.toString(),
            currency: booking.currency,
          }),
          skipDuplicates: true,
        });
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.audit.record({
      actorId: actor.id,
      action: "booking.cancelled",
      resource: "booking",
      resourceId: result.id,
    });
    return { id: result.id, status: result.status };
  }

  async approveOwnerRequest(actor: AuthenticatedActor, bookingId: string) {
    return this.decideOwnerRequest(actor, bookingId, "APPROVE");
  }

  async rejectOwnerRequest(actor: AuthenticatedActor, bookingId: string) {
    return this.decideOwnerRequest(actor, bookingId, "REJECT");
  }

  private async decideOwnerRequest(
    actor: AuthenticatedActor,
    bookingId: string,
    decision: "APPROVE" | "REJECT",
  ) {
    if (actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN)
      throw new ForbiddenException("Only the property's owner or an administrator can decide.");
    if (actor.role === UserRole.OWNER && !actor.ownerProfileId)
      throw new ForbiddenException("An owner profile is required.");

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const booking = await tx.booking.findUnique({
              where: { id: bookingId },
              include: {
                property: { include: { ownerProfile: { select: { id: true, userId: true } } } },
                hold: { include: { lines: true } },
                payment: true,
                statusHistory: {
                  orderBy: { createdAt: "desc" },
                  take: 10,
                },
              },
            });
            if (!booking) throw new NotFoundException("Booking request not found.");
            if (
              actor.role === UserRole.OWNER &&
              booking.property.ownerProfile.id !== actor.ownerProfileId
            ) {
              throw new ForbiddenException("This booking belongs to another owner.");
            }

            const decisionReason =
              decision === "APPROVE"
                ? "Owner approved booking request."
                : "Owner rejected booking request.";
            const replayedDecision = booking.statusHistory.some(
              (entry) =>
                entry.actorId === actor.id &&
                entry.toStatus === (decision === "APPROVE" ? "PAYMENT_PENDING" : "REJECTED") &&
                entry.reason === decisionReason,
            );
            if (replayedDecision) return this.serializeBooking(booking);

            const now = new Date();
            if (booking.mode !== "OWNER_APPROVAL" || booking.status !== "PENDING_OWNER_APPROVAL") {
              throw new ConflictException("This booking is no longer awaiting an owner decision.");
            }
            if (!isDeadlineOpen(booking.approvalDeadline, now))
              throw new ConflictException("The two-hour owner response window has expired.");
            if (
              !booking.hold ||
              booking.hold.status !== "ACTIVE" ||
              booking.hold.expiresAt <= now
            ) {
              throw new ConflictException("The inventory reservation has expired.");
            }

            if (decision === "REJECT") {
              await this.releaseHold(tx, booking.hold.id);
              const changed = await tx.booking.updateMany({
                where: {
                  id: booking.id,
                  mode: "OWNER_APPROVAL",
                  status: "PENDING_OWNER_APPROVAL",
                  approvalDeadline: { gt: now },
                },
                data: { status: "REJECTED" },
              });
              if (changed.count !== 1)
                throw new ConflictException("This booking request was already decided.");
              await tx.bookingStatusHistory.create({
                data: {
                  bookingId: booking.id,
                  fromStatus: booking.status,
                  toStatus: "REJECTED",
                  actorId: actor.id,
                  reason: decisionReason,
                },
              });
              await tx.notification.createMany({
                data: bookingNotificationRecipients({
                  bookingId: booking.id,
                  type: "OWNER_APPROVAL_REJECTED",
                  guestId: booking.guestId,
                  ownerUserId: null,
                  reference: booking.reference,
                  propertyTitle: booking.property.title,
                  checkIn: booking.checkIn.toISOString().slice(0, 10),
                  checkOut: booking.checkOut.toISOString().slice(0, 10),
                  totalMinor: booking.totalMinor.toString(),
                  currency: booking.currency,
                }),
                skipDuplicates: true,
              });
              await tx.auditLog.create({
                data: {
                  actorId: actor.id,
                  action: "booking.owner_rejected",
                  resource: "booking",
                  resourceId: booking.id,
                },
              });
              return { id: booking.id, reference: booking.reference, status: "REJECTED" };
            }

            if (booking.payment)
              throw new ConflictException("Payment must not exist before owner approval.");
            const paymentDeadline = ownerPaymentDeadline(now);
            const extended = await tx.inventoryHold.updateMany({
              where: {
                id: booking.hold.id,
                status: "ACTIVE",
                expiresAt: { gt: now },
              },
              data: { expiresAt: paymentDeadline },
            });
            if (extended.count !== 1)
              throw new ConflictException("The inventory reservation has expired.");
            const changed = await tx.booking.updateMany({
              where: {
                id: booking.id,
                mode: "OWNER_APPROVAL",
                status: "PENDING_OWNER_APPROVAL",
                approvalDeadline: { gt: now },
              },
              data: { status: "PAYMENT_PENDING", paymentDeadline },
            });
            if (changed.count !== 1)
              throw new ConflictException("This booking request was already decided.");
            await tx.payment.create({
              data: {
                bookingId: booking.id,
                amountMinor: booking.subtotalMinor,
                currency: booking.currency,
                status: "CREATED",
              },
            });
            await tx.bookingStatusHistory.create({
              data: {
                bookingId: booking.id,
                fromStatus: booking.status,
                toStatus: "PAYMENT_PENDING",
                actorId: actor.id,
                reason: decisionReason,
              },
            });
            await tx.notification.createMany({
              data: bookingNotificationRecipients({
                bookingId: booking.id,
                type: "OWNER_APPROVAL_APPROVED",
                guestId: booking.guestId,
                ownerUserId: null,
                reference: booking.reference,
                propertyTitle: booking.property.title,
                checkIn: booking.checkIn.toISOString().slice(0, 10),
                checkOut: booking.checkOut.toISOString().slice(0, 10),
                totalMinor: booking.totalMinor.toString(),
                currency: booking.currency,
                paymentDeadline: paymentDeadline.toISOString(),
              }),
              skipDuplicates: true,
            });
            await tx.auditLog.create({
              data: {
                actorId: actor.id,
                action: "booking.owner_approved",
                resource: "booking",
                resourceId: booking.id,
                metadata: { paymentDeadline: paymentDeadline.toISOString() },
              },
            });
            return {
              id: booking.id,
              reference: booking.reference,
              status: "PAYMENT_PENDING",
              paymentDeadline,
              holdExpiresAt: paymentDeadline,
            };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (attempt < 2 && isRetryableSerializationFailure(error)) continue;
        throw error;
      }
    }
    throw new ConflictException("The booking decision could not be completed. Please retry.");
  }

  async ownerBookings(actor: AuthenticatedActor) {
    if (actor.role !== UserRole.OWNER || !actor.ownerProfileId)
      throw new ForbiddenException("An owner profile is required.");
    return this.prisma.booking
      .findMany({
        where: { property: { ownerProfileId: actor.ownerProfileId } },
        orderBy: { createdAt: "desc" },
        include: {
          property: { select: { id: true, title: true } },
          lines: { include: { roomType: { select: { name: true } } } },
          payment: true,
          hold: true,
        },
        take: 100,
      })
      .then((rows) =>
        rows.map((row) => ({
          id: row.id,
          reference: row.reference,
          status: row.status,
          mode: row.mode,
          approvalDeadline: row.approvalDeadline,
          paymentDeadline: row.paymentDeadline,
          holdExpiresAt: row.hold?.expiresAt ?? null,
          checkIn: row.checkIn,
          checkOut: row.checkOut,
          guestCount: row.guestCount,
          roomCount: row.roomCount,
          property: row.property,
          paymentStatus: row.payment?.status ?? null,
          totalMinor: row.totalMinor.toString(),
          currency: row.currency,
        })),
      );
  }

  async releaseHold(tx: Prisma.TransactionClient, holdId: string | undefined): Promise<void> {
    if (!holdId) return;
    const hold = await tx.inventoryHold.findUnique({
      where: { id: holdId },
      include: { lines: true },
    });
    if (!hold || hold.status !== "ACTIVE") return;
    for (const line of hold.lines) {
      const changed = await tx.inventoryDay.updateMany({
        where: { roomTypeId: line.roomTypeId, date: line.date, heldUnits: { gte: line.units } },
        data: { heldUnits: { decrement: line.units }, version: { increment: 1 } },
      });
      if (changed.count !== 1)
        throw new ConflictException(
          "Inventory hold counters are inconsistent; manual review is required.",
        );
    }
    await tx.inventoryHold.update({ where: { id: holdId }, data: { status: "RELEASED" } });
  }

  private serializeBooking<
    T extends {
      subtotalMinor: bigint;
      commissionMinor: bigint;
      totalMinor: bigint;
      lines?: Array<{ nightlyRateMinor: bigint; lineTotalMinor: bigint }>;
    },
  >(booking: T) {
    return {
      ...booking,
      subtotalMinor: booking.subtotalMinor.toString(),
      commissionMinor: booking.commissionMinor.toString(),
      totalMinor: booking.totalMinor.toString(),
      ...(booking.lines
        ? {
            lines: booking.lines.map((line) => ({
              ...line,
              nightlyRateMinor: line.nightlyRateMinor.toString(),
              lineTotalMinor: line.lineTotalMinor.toString(),
            })),
          }
        : {}),
    };
  }
}
