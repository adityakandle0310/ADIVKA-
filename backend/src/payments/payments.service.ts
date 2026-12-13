import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import Razorpay from "razorpay";
import { createHash, randomUUID } from "node:crypto";
import type { AuthenticatedActor } from "../auth/identity.js";
import { AuditService } from "../common/audit.service.js";
import { env } from "../config/env.js";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { bookingNotificationRecipients } from "../notifications/booking-notification.js";
import { verifyCheckoutSignature, verifyWebhookSignature } from "./payment-signatures.js";

interface RazorpayPaymentEntity {
  id?: string;
  order_id?: string | null;
  amount?: number;
  currency?: string;
  status?: string;
  captured?: boolean;
}

interface RazorpayWebhookEvent {
  event?: string;
  payload?: {
    payment?: { entity?: RazorpayPaymentEntity };
    order?: { entity?: { id?: string; amount?: number; amount_paid?: number; status?: string } };
  };
}

const supportedWebhookEvents = new Set([
  "payment.failed",
  "payment.authorized",
  "payment.captured",
  "order.paid",
]);

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async createTestOrder(actor: AuthenticatedActor, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, guestId: actor.id },
      include: { payment: true, hold: true },
    });
    if (!booking) throw new NotFoundException("Booking not found.");
    if (booking.mode !== "INSTANT") {
      throw new ConflictException(
        "Owner-approval checkout is disabled pending approval of its authorization/capture/refund policy.",
      );
    }
    if (
      booking.status !== "PAYMENT_PENDING" ||
      !booking.payment ||
      (booking.payment.status !== "CREATED" && booking.payment.status !== "FAILED")
    ) {
      throw new ConflictException("This booking is not awaiting payment.");
    }
    if (!booking.hold || booking.hold.status !== "ACTIVE" || booking.hold.expiresAt <= new Date()) {
      throw new ConflictException(
        "The inventory hold has expired. Create a new booking to recheck availability.",
      );
    }
    if (!booking.payment) throw new ConflictException("The booking has no payment record.");
    if (
      booking.payment.providerOrderId &&
      (booking.payment.status === "CREATED" || booking.payment.status === "FAILED")
    ) {
      return {
        orderId: booking.payment.providerOrderId,
        amount: Number(booking.payment.amountMinor),
        currency: booking.payment.currency,
        keyId: env.RAZORPAY_KEY_ID,
        testMode: true,
      };
    }

    if (booking.payment.status !== "CREATED")
      throw new ConflictException(
        "The failed payment has no reusable provider order. Create a new booking to retry.",
      );

    const client = this.razorpayClient();
    const amount = Number(booking.payment.amountMinor);
    if (!Number.isSafeInteger(amount))
      throw new ConflictException("The payment amount is outside the supported range.");

    const token = randomUUID();
    const claim = await this.prisma.payment.updateMany({
      where: {
        id: booking.payment.id,
        providerOrderId: null,
        status: "CREATED",
        OR: [{ orderCreationExpiresAt: null }, { orderCreationExpiresAt: { lt: new Date() } }],
      },
      data: { orderCreationToken: token, orderCreationExpiresAt: new Date(Date.now() + 60_000) },
    });
    if (claim.count !== 1)
      throw new ConflictException("Payment order creation is already in progress. Retry shortly.");

    try {
      const order = await client.orders.create({
        amount,
        currency: booking.currency,
        receipt: booking.reference,
        notes: { bookingId: booking.id },
      });
      await this.prisma.payment.updateMany({
        where: { id: booking.payment.id, orderCreationToken: token },
        data: { providerOrderId: order.id, orderCreationToken: null, orderCreationExpiresAt: null },
      });
      await this.audit.record({
        actorId: actor.id,
        action: "payment.test_order_created",
        resource: "payment",
        resourceId: booking.payment.id,
      });
      return {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: env.RAZORPAY_KEY_ID,
        testMode: true,
      };
    } catch {
      await this.prisma.payment.updateMany({
        where: { id: booking.payment.id, orderCreationToken: token },
        data: { status: "REVIEW_REQUIRED", orderCreationToken: null, orderCreationExpiresAt: null },
      });
      throw new ServiceUnavailableException(
        "The test payment order could not be confirmed. Check the provider dashboard before retrying.",
      );
    }
  }

  async verifyCheckout(
    actor: AuthenticatedActor,
    input: {
      bookingId: string;
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    },
  ) {
    if (actor.role !== "GUEST")
      throw new ForbiddenException(
        "Only the guest who created this booking can verify its payment.",
      );
    const booking = await this.prisma.booking.findFirst({
      where: { id: input.bookingId, guestId: actor.id },
      include: { payment: true, hold: true },
    });
    if (!booking || !booking.payment) throw new NotFoundException("Booking or payment not found.");
    if (booking.mode !== "INSTANT")
      throw new ConflictException("Payment verification is disabled for owner-approval bookings.");
    if (
      !booking.payment.providerOrderId ||
      booking.payment.providerOrderId !== input.razorpay_order_id
    ) {
      throw new UnauthorizedException("The payment order does not match this booking.");
    }
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (
      !keySecret ||
      !verifyCheckoutSignature(
        input.razorpay_order_id,
        input.razorpay_payment_id,
        input.razorpay_signature,
        keySecret,
      )
    ) {
      throw new UnauthorizedException("Payment signature verification failed.");
    }

    const client = this.razorpayClient();
    let providerPayment = (await client.payments.fetch(
      input.razorpay_payment_id,
    )) as unknown as RazorpayPaymentEntity;
    if (providerPayment.id !== input.razorpay_payment_id)
      throw new UnauthorizedException("The provider returned a different payment.");
    this.assertPaymentBelongsToOrder(providerPayment, input.razorpay_order_id);
    if (
      !this.paymentAmountMatchesBooking(
        providerPayment,
        Number(booking.payment.amountMinor),
        booking.currency,
      )
    ) {
      await this.markPaymentForReview(
        booking.payment.id,
        booking.id,
        "Verified provider payment amount or currency did not match the booking.",
        "payment.provider_amount_mismatch",
        undefined,
        undefined,
        input.razorpay_payment_id,
      );
      return {
        verified: true,
        paymentStatus: "review_required",
        bookingStatus: "PAYMENT_REVIEW_REQUIRED",
      };
    }

    if (providerPayment.status === "authorized" && env.RAZORPAY_CAPTURE_AUTHORIZED) {
      providerPayment = (await client.payments.capture(
        input.razorpay_payment_id,
        Number(booking.payment.amountMinor),
        booking.currency,
      )) as unknown as RazorpayPaymentEntity;
      if (providerPayment.id !== input.razorpay_payment_id)
        throw new UnauthorizedException("The provider returned a different payment.");
      this.assertPaymentBelongsToOrder(providerPayment, input.razorpay_order_id);
      if (
        !this.paymentAmountMatchesBooking(
          providerPayment,
          Number(booking.payment.amountMinor),
          booking.currency,
        )
      ) {
        await this.markPaymentForReview(
          booking.payment.id,
          booking.id,
          "Captured provider payment amount or currency did not match the booking.",
          "payment.provider_amount_mismatch",
          undefined,
          undefined,
          input.razorpay_payment_id,
        );
        return {
          verified: true,
          paymentStatus: "review_required",
          bookingStatus: "PAYMENT_REVIEW_REQUIRED",
        };
      }
    }

    if (providerPayment.status !== "captured" && providerPayment.captured !== true) {
      if (providerPayment.status === "authorized" || providerPayment.status === "failed") {
        const outcome = await this.prisma.$transaction(
          (tx) =>
            this.recordNonFinalPaymentEvent(
              tx,
              { ...providerPayment, order_id: input.razorpay_order_id },
              providerPayment.status === "authorized" ? "payment.authorized" : "payment.failed",
              booking.payment!.id,
            ),
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
        const current =
          outcome === "IGNORED"
            ? await this.prisma.payment.findUnique({
                where: { id: booking.payment.id },
                select: { status: true },
              })
            : undefined;
        return {
          verified: true,
          paymentStatus:
            outcome === "REVIEW_REQUIRED"
              ? "review_required"
              : outcome === "APPLIED"
                ? providerPayment.status
                : (current?.status.toLowerCase() ?? booking.payment.status.toLowerCase()),
          bookingStatus:
            outcome === "IGNORED"
              ? booking.status
              : outcome === "REVIEW_REQUIRED"
                ? "PAYMENT_REVIEW_REQUIRED"
                : booking.status,
        };
      }
      return {
        verified: true,
        paymentStatus: providerPayment.status ?? "unknown",
        bookingStatus: booking.status,
      };
    }

    const status = await this.recordCapturedPayment({
      orderId: input.razorpay_order_id,
      paymentId: input.razorpay_payment_id,
      amount: providerPayment.amount!,
      currency: providerPayment.currency!,
      source: "checkout_verification",
    });
    return { verified: true, paymentStatus: "captured", bookingStatus: status };
  }

  async reconcilePaymentAttempt(actor: AuthenticatedActor, bookingId: string, paymentId: string) {
    if (actor.role !== "GUEST")
      throw new ForbiddenException(
        "Only the guest who created this booking can reconcile its payment.",
      );
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, guestId: actor.id },
      include: { payment: true, hold: true },
    });
    if (!booking?.payment || !booking.payment.providerOrderId)
      throw new NotFoundException("Booking payment order not found.");
    if (booking.mode !== "INSTANT")
      throw new ConflictException(
        "Payment reconciliation is disabled for owner-approval bookings.",
      );
    if (
      !["CREATED", "AUTHORIZED", "FAILED", "CAPTURED", "REVIEW_REQUIRED"].includes(
        booking.payment.status,
      )
    ) {
      throw new ConflictException("This payment cannot be reconciled in its current state.");
    }

    const client = this.razorpayClient();
    let providerPayment = (await client.payments.fetch(
      paymentId,
    )) as unknown as RazorpayPaymentEntity;
    if (providerPayment.id !== paymentId)
      throw new UnauthorizedException("The provider returned a different payment.");
    if (providerPayment.order_id !== booking.payment.providerOrderId) {
      if (providerPayment.order_id !== null && providerPayment.order_id !== undefined) {
        throw new UnauthorizedException(
          "The provider payment does not belong to this booking order.",
        );
      }
      const orderPayments = await client.orders.fetchPayments(booking.payment.providerOrderId);
      const associated = orderPayments.items.find(
        (candidate) => candidate.id === paymentId,
      ) as unknown as RazorpayPaymentEntity | undefined;
      if (!associated)
        throw new UnauthorizedException(
          "The provider payment could not be associated with this booking order.",
        );
      providerPayment = {
        ...associated,
        ...providerPayment,
        order_id: booking.payment.providerOrderId,
      };
    }
    if (
      !this.paymentAmountMatchesBooking(
        providerPayment,
        Number(booking.payment.amountMinor),
        booking.currency,
      )
    ) {
      await this.markPaymentForReview(
        booking.payment.id,
        booking.id,
        "Verified provider payment amount or currency did not match the booking.",
        "payment.provider_amount_mismatch",
        undefined,
        undefined,
        paymentId,
      );
      return {
        verified: true,
        paymentStatus: "review_required",
        bookingStatus: "PAYMENT_REVIEW_REQUIRED",
      };
    }

    if (providerPayment.status === "captured" || providerPayment.captured === true) {
      const bookingStatus = await this.recordCapturedPayment({
        orderId: booking.payment.providerOrderId,
        paymentId,
        amount: providerPayment.amount!,
        currency: providerPayment.currency!,
        source: "checkout_failure_reconciliation",
      });
      return { verified: true, paymentStatus: "captured", bookingStatus };
    }
    if (providerPayment.status === "authorized" || providerPayment.status === "failed") {
      const outcome = await this.prisma.$transaction(
        (tx) =>
          this.recordNonFinalPaymentEvent(
            tx,
            { ...providerPayment, order_id: booking.payment!.providerOrderId },
            providerPayment.status === "authorized" ? "payment.authorized" : "payment.failed",
            booking.payment!.id,
          ),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      const current =
        outcome === "IGNORED"
          ? await this.prisma.payment.findUnique({
              where: { id: booking.payment.id },
              select: { status: true },
            })
          : undefined;
      return {
        verified: true,
        paymentStatus:
          outcome === "REVIEW_REQUIRED"
            ? "review_required"
            : outcome === "APPLIED"
              ? providerPayment.status
              : (current?.status.toLowerCase() ?? booking.payment.status.toLowerCase()),
        bookingStatus:
          outcome === "IGNORED"
            ? booking.status
            : outcome === "REVIEW_REQUIRED"
              ? "PAYMENT_REVIEW_REQUIRED"
              : booking.status,
      };
    }
    return {
      verified: true,
      paymentStatus: providerPayment.status ?? "unknown",
      bookingStatus: booking.status,
    };
  }

  async receiveWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    eventId: string | undefined,
  ) {
    const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!rawBody || !signature || !webhookSecret || !eventId || eventId.length > 200) {
      throw new UnauthorizedException("Webhook signature or event metadata is missing.");
    }
    if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
      throw new UnauthorizedException("Webhook signature verification failed.");
    }

    let event: RazorpayWebhookEvent;
    try {
      event = JSON.parse(rawBody.toString("utf8")) as RazorpayWebhookEvent;
    } catch {
      throw new BadRequestException("Webhook payload is invalid.");
    }
    if (
      !event ||
      typeof event !== "object" ||
      Array.isArray(event) ||
      typeof event.event !== "string" ||
      !event.event ||
      event.event.length > 100
    ) {
      throw new BadRequestException("Webhook event type is invalid.");
    }

    const payloadHash = createHash("sha256").update(rawBody).digest("hex");
    try {
      const result = await this.prisma.$transaction(
        async (tx) => {
          const record = await tx.paymentWebhookEvent.create({
            data: { providerEventId: eventId, eventType: event.event!, payloadHash },
          });
          const entity = event.payload?.payment?.entity;
          let bookingStatus: string | undefined;

          let handled = false;
          if (
            supportedWebhookEvents.has(event.event!) &&
            entity?.id &&
            Number.isSafeInteger(entity.amount) &&
            typeof entity.currency === "string"
          ) {
            const orderEntity = event.payload?.order?.entity;
            const validPaidOrder =
              event.event !== "order.paid" ||
              Boolean(
                entity.order_id &&
                orderEntity?.id === entity.order_id &&
                orderEntity.status === "paid" &&
                orderEntity.amount === entity.amount &&
                orderEntity.amount_paid === entity.amount,
              );
            if (
              (event.event === "payment.captured" || event.event === "order.paid") &&
              validPaidOrder &&
              (entity.status === "captured" || entity.captured === true)
            ) {
              if (
                entity.order_id ||
                (await tx.payment.findFirst({
                  where: { providerPaymentId: entity.id },
                  select: { id: true },
                }))
              ) {
                bookingStatus = await this.recordCapturedPayment({
                  orderId: entity.order_id ?? undefined,
                  paymentId: entity.id,
                  amount: entity.amount!,
                  currency: entity.currency,
                  source: "verified_webhook",
                  transaction: tx,
                });
                handled = bookingStatus !== "UNMATCHED_PAYMENT_REVIEW";
              }
            } else if (
              (event.event === "payment.authorized" && entity.status === "authorized") ||
              (event.event === "payment.failed" && entity.status === "failed")
            ) {
              handled =
                (await this.recordNonFinalPaymentEvent(tx, entity, event.event)) !== "IGNORED";
            }
          }

          await tx.paymentWebhookEvent.update({
            where: { id: record.id },
            data: { status: handled ? "PROCESSED" : "IGNORED", processedAt: new Date() },
          });
          return { received: true, bookingStatus };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return result;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const duplicate = await this.prisma.paymentWebhookEvent.findUnique({
          where: { providerEventId: eventId },
          select: { id: true, payloadHash: true, eventType: true },
        });
        if (duplicate) {
          if (duplicate.payloadHash !== payloadHash || duplicate.eventType !== event.event) {
            throw new ConflictException(
              "The provider event ID was already used for a different webhook payload.",
            );
          }
          return { received: true, duplicate: true };
        }
      }
      throw error;
    }
  }

  private async recordCapturedPayment(input: {
    orderId: string | undefined;
    paymentId: string;
    amount: number;
    currency: string;
    source: string;
    transaction?: Prisma.TransactionClient;
  }): Promise<string> {
    const perform = async (tx: Prisma.TransactionClient) => {
      const payment = await tx.payment.findFirst({
        where: input.orderId
          ? { providerOrderId: input.orderId }
          : { providerPaymentId: input.paymentId },
        include: {
          booking: {
            include: {
              hold: { include: { lines: true } },
              property: { include: { ownerProfile: { select: { userId: true } } } },
            },
          },
        },
      });
      if (!payment) return "UNMATCHED_PAYMENT_REVIEW";
      if (input.orderId && payment.providerOrderId !== input.orderId)
        return "UNMATCHED_PAYMENT_REVIEW";
      if (["REFUND_PENDING", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status))
        return payment.booking.status;
      if (payment.amountMinor !== BigInt(input.amount) || payment.currency !== input.currency) {
        await this.markPaymentForReview(
          payment.id,
          payment.bookingId,
          "Captured payment amount or currency did not match the booking.",
          "payment.amount_mismatch",
          input.source,
          tx,
          input.paymentId,
        );
        return "PAYMENT_REVIEW_REQUIRED";
      }
      if (payment.status === "CAPTURED" && payment.booking.status === "CONFIRMED")
        return "CONFIRMED";
      if (payment.booking.status === "PAYMENT_REVIEW_REQUIRED") return "PAYMENT_REVIEW_REQUIRED";

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "CAPTURED", providerPaymentId: input.paymentId, capturedAt: new Date() },
      });

      const booking = payment.booking;
      const hold = booking.hold;
      if (booking.mode !== "INSTANT") {
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: "PAYMENT_REVIEW_REQUIRED" },
        });
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: booking.id,
            fromStatus: booking.status,
            toStatus: "PAYMENT_REVIEW_REQUIRED",
            reason: "Owner-approval payment policy is not approved.",
          },
        });
        await tx.auditLog.create({
          data: {
            action: "payment.owner_approval_review_required",
            resource: "booking",
            resourceId: booking.id,
            metadata: { source: input.source },
          },
        });
        return "PAYMENT_REVIEW_REQUIRED";
      }

      if (
        booking.status !== "PAYMENT_PENDING" ||
        !hold ||
        hold.status !== "ACTIVE" ||
        hold.expiresAt <= new Date()
      ) {
        if (booking.status !== "PAYMENT_REVIEW_REQUIRED") {
          await tx.booking.update({
            where: { id: booking.id },
            data: { status: "PAYMENT_REVIEW_REQUIRED" },
          });
          await tx.bookingStatusHistory.create({
            data: {
              bookingId: booking.id,
              fromStatus: booking.status,
              toStatus: "PAYMENT_REVIEW_REQUIRED",
              reason: "Captured payment arrived after the inventory hold was unavailable.",
            },
          });
        }
        await tx.auditLog.create({
          data: {
            action: "payment.captured_after_hold",
            resource: "booking",
            resourceId: booking.id,
            metadata: { source: input.source },
          },
        });
        return "PAYMENT_REVIEW_REQUIRED";
      }

      const inventory = await tx.inventoryDay.findMany({
        where: { OR: hold.lines.map((line) => ({ roomTypeId: line.roomTypeId, date: line.date })) },
        select: { roomTypeId: true, date: true, heldUnits: true },
      });
      const inventoryByNight = new Map(
        inventory.map((night) => [`${night.roomTypeId}:${night.date.toISOString()}`, night]),
      );
      const holdsStillPresent =
        hold.lines.length > 0 &&
        hold.lines.every((line) => {
          const night = inventoryByNight.get(`${line.roomTypeId}:${line.date.toISOString()}`);
          return night !== undefined && night.heldUnits >= line.units;
        });
      if (!holdsStillPresent) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: "REVIEW_REQUIRED", providerPaymentId: input.paymentId },
        });
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: "PAYMENT_REVIEW_REQUIRED" },
        });
        await tx.bookingStatusHistory.create({
          data: {
            bookingId: booking.id,
            fromStatus: booking.status,
            toStatus: "PAYMENT_REVIEW_REQUIRED",
            reason: "Captured payment could not be reconciled with all inventory holds.",
          },
        });
        await tx.auditLog.create({
          data: {
            action: "payment.inventory_revalidation_failed",
            resource: "booking",
            resourceId: booking.id,
            metadata: { source: input.source },
          },
        });
        return "PAYMENT_REVIEW_REQUIRED";
      }

      for (const line of hold.lines) {
        const updated = await tx.inventoryDay.updateMany({
          where: { roomTypeId: line.roomTypeId, date: line.date, heldUnits: { gte: line.units } },
          data: {
            heldUnits: { decrement: line.units },
            reservedUnits: { increment: line.units },
            version: { increment: 1 },
          },
        });
        if (updated.count !== 1) {
          throw new ConflictException(
            "Inventory changed during payment reconciliation; retry the verified event.",
          );
        }
      }

      await tx.inventoryHold.update({ where: { id: hold.id }, data: { status: "CONSUMED" } });
      await tx.booking.update({ where: { id: booking.id }, data: { status: "CONFIRMED" } });
      await tx.bookingStatusHistory.create({
        data: {
          bookingId: booking.id,
          fromStatus: booking.status,
          toStatus: "CONFIRMED",
          reason: "Server verified captured payment and inventory.",
        },
      });
      await tx.auditLog.create({
        data: {
          action: "booking.confirmed",
          resource: "booking",
          resourceId: booking.id,
          metadata: { source: input.source },
        },
      });
      await tx.notification.createMany({
        data: bookingNotificationRecipients({
          bookingId: booking.id,
          type: "BOOKING_CONFIRMED",
          guestId: booking.guestId,
          ownerUserId: booking.property?.ownerProfile?.userId ?? null,
          reference: booking.reference ?? booking.id,
          propertyTitle: booking.property?.title ?? "Your stay",
          checkIn:
            booking.checkIn instanceof Date ? booking.checkIn.toISOString().slice(0, 10) : "",
          checkOut:
            booking.checkOut instanceof Date ? booking.checkOut.toISOString().slice(0, 10) : "",
          totalMinor: booking.totalMinor?.toString() ?? payment.amountMinor.toString(),
          currency: booking.currency,
        }),
        skipDuplicates: true,
      });
      return "CONFIRMED";
    };

    if (input.transaction) return perform(input.transaction);
    return this.prisma.$transaction(perform, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  private async recordNonFinalPaymentEvent(
    tx: Prisma.TransactionClient,
    entity: RazorpayPaymentEntity,
    eventType: string,
    knownPaymentId?: string,
  ): Promise<"APPLIED" | "IGNORED" | "REVIEW_REQUIRED"> {
    const orderId = entity.order_id;
    const paymentId = entity.id;
    if (!paymentId) return "IGNORED";
    const payment = knownPaymentId
      ? await tx.payment.findUnique({ where: { id: knownPaymentId } })
      : orderId
        ? await tx.payment.findFirst({ where: { providerOrderId: orderId } })
        : await tx.payment.findFirst({ where: { providerPaymentId: paymentId } });
    if (!payment || (orderId && payment.providerOrderId !== orderId)) return "IGNORED";
    if (
      ["CAPTURED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REFUNDED", "REVIEW_REQUIRED"].includes(
        payment.status,
      )
    )
      return "IGNORED";
    if (
      payment.providerPaymentId &&
      payment.providerPaymentId !== paymentId &&
      payment.status === "AUTHORIZED"
    )
      return "IGNORED";
    if (
      !Number.isSafeInteger(entity.amount) ||
      !entity.currency ||
      payment.amountMinor !== BigInt(entity.amount!) ||
      payment.currency !== entity.currency
    ) {
      await this.markPaymentForReview(
        payment.id,
        payment.bookingId,
        "Provider payment amount or currency did not match the booking.",
        "payment.nonfinal_amount_mismatch",
        undefined,
        tx,
        paymentId,
      );
      return "REVIEW_REQUIRED";
    }
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        providerPaymentId: paymentId,
        status: eventType === "payment.authorized" ? "AUTHORIZED" : "FAILED",
      },
    });
    return "APPLIED";
  }

  private assertPaymentBelongsToOrder(payment: RazorpayPaymentEntity, orderId: string): void {
    if (payment.order_id !== orderId)
      throw new UnauthorizedException(
        "The provider payment does not belong to the server-created order.",
      );
  }

  private paymentAmountMatchesBooking(
    payment: RazorpayPaymentEntity,
    amount: number,
    currency: string,
  ): boolean {
    return payment.amount === amount && payment.currency === currency;
  }

  private async markPaymentForReview(
    paymentId: string,
    bookingId: string,
    reason: string,
    action: string,
    source?: string,
    transaction?: Prisma.TransactionClient,
    providerPaymentId?: string,
  ): Promise<void> {
    const apply = async (tx: Prisma.TransactionClient) => {
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: { status: true },
      });
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: "REVIEW_REQUIRED", ...(providerPaymentId ? { providerPaymentId } : {}) },
      });
      if (booking && booking.status !== "PAYMENT_REVIEW_REQUIRED") {
        await tx.booking.update({
          where: { id: bookingId },
          data: { status: "PAYMENT_REVIEW_REQUIRED" },
        });
        await tx.bookingStatusHistory.create({
          data: {
            bookingId,
            fromStatus: booking.status,
            toStatus: "PAYMENT_REVIEW_REQUIRED",
            reason,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          action,
          resource: "payment",
          resourceId: paymentId,
          metadata: source ? { source } : undefined,
        },
      });
    };
    if (transaction) return apply(transaction);
    await this.prisma.$transaction(apply, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  private razorpayClient(): Razorpay {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new ServiceUnavailableException("Razorpay test credentials are not configured.");
    }
    return new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
  }
}
