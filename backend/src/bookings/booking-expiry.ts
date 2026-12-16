import { Prisma } from "../generated/prisma/client.js";
import { bookingNotificationRecipients } from "../notifications/booking-notification.js";
import { PrismaService } from "../prisma/prisma.service.js";

export interface BookingExpiryResult {
  ownerApprovalExpired: number;
  paymentWindowExpired: number;
}

export async function expireDueBookingHolds(
  prisma: PrismaService,
  now = new Date(),
): Promise<BookingExpiryResult> {
  const candidates = await prisma.inventoryHold.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: now } },
    orderBy: { expiresAt: "asc" },
    take: 100,
    select: { id: true },
  });
  const result: BookingExpiryResult = { ownerApprovalExpired: 0, paymentWindowExpired: 0 };

  for (const candidate of candidates) {
    const outcome = await prisma.$transaction(
      async (tx) => {
        const hold = await tx.inventoryHold.findUnique({
          where: { id: candidate.id },
          include: {
            lines: true,
            booking: {
              include: {
                payment: true,
                property: { include: { ownerProfile: { select: { userId: true } } } },
              },
            },
          },
        });
        if (!hold || hold.status !== "ACTIVE" || hold.expiresAt > now) return null;

        const booking = hold.booking;
        const isOwnerApprovalDue =
          booking.mode === "OWNER_APPROVAL" &&
          booking.status === "PENDING_OWNER_APPROVAL" &&
          booking.approvalDeadline !== null &&
          booking.approvalDeadline <= now;
        const isPaymentWindowDue =
          (booking.status === "PAYMENT_PENDING" || booking.status === "PAYMENT_REVIEW_REQUIRED") &&
          (booking.paymentDeadline === null || booking.paymentDeadline <= now);
        if (!isOwnerApprovalDue && !isPaymentWindowDue) return null;

        const claimed = await tx.inventoryHold.updateMany({
          where: { id: hold.id, status: "ACTIVE", expiresAt: { lte: now } },
          data: { status: "EXPIRED" },
        });
        if (claimed.count !== 1) return null;

        for (const line of hold.lines) {
          const inventory = await tx.inventoryDay.updateMany({
            where: { roomTypeId: line.roomTypeId, date: line.date, heldUnits: { gte: line.units } },
            data: { heldUnits: { decrement: line.units }, version: { increment: 1 } },
          });
          if (inventory.count !== 1) throw new Error("Inventory hold counters are inconsistent.");
        }

        const paymentNeedsReview =
          isPaymentWindowDue &&
          (booking.payment?.status === "CAPTURED" || booking.payment?.status === "AUTHORIZED");
        const nextStatus =
          paymentNeedsReview || booking.status === "PAYMENT_REVIEW_REQUIRED"
            ? "PAYMENT_REVIEW_REQUIRED"
            : "EXPIRED";
        if (booking.status !== nextStatus) {
          const transition = await tx.booking.updateMany({
            where: {
              id: booking.id,
              status: isOwnerApprovalDue ? "PENDING_OWNER_APPROVAL" : "PAYMENT_PENDING",
            },
            data: { status: nextStatus },
          });
          if (transition.count !== 1)
            throw new Error("Booking changed while expiring its inventory hold.");
        }

        if (isPaymentWindowDue && booking.payment) {
          if (booking.payment.status === "AUTHORIZED") {
            await tx.payment.updateMany({
              where: { id: booking.payment.id, status: "AUTHORIZED" },
              data: { status: "REVIEW_REQUIRED" },
            });
          } else if (booking.payment.status !== "CAPTURED") {
            await tx.payment.updateMany({
              where: { id: booking.payment.id, status: { in: ["CREATED", "FAILED"] } },
              data: { status: "EXPIRED" },
            });
          }
        }

        if (booking.status !== nextStatus) {
          await tx.bookingStatusHistory.create({
            data: {
              bookingId: booking.id,
              fromStatus: booking.status,
              toStatus: nextStatus,
              reason: isOwnerApprovalDue
                ? "The two-hour owner response window expired."
                : paymentNeedsReview
                  ? "The payment window expired with a provider payment requiring review."
                  : "The fifteen-minute payment window expired.",
            },
          });
        }
        await tx.notification.createMany({
          data: bookingNotificationRecipients({
            bookingId: booking.id,
            type: isOwnerApprovalDue ? "OWNER_APPROVAL_EXPIRED" : "PAYMENT_WINDOW_EXPIRED",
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
            action: isOwnerApprovalDue
              ? "booking.owner_approval_expired"
              : "booking.payment_window_expired",
            resource: "booking",
            resourceId: booking.id,
          },
        });
        return isOwnerApprovalDue ? "OWNER_APPROVAL" : "PAYMENT";
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (outcome === "OWNER_APPROVAL") result.ownerApprovalExpired += 1;
    if (outcome === "PAYMENT") result.paymentWindowExpired += 1;
  }
  return result;
}
