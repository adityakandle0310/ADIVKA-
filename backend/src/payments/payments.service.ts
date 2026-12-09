import {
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
import { PaymentStatus, Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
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
  payload?: { payment?: { entity?: RazorpayPaymentEntity } };
}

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
      throw new ConflictException("Owner-approval checkout is disabled pending approval of its authorization/capture/refund policy.");
    }
    if (booking.status !== "PAYMENT_PENDING" || booking.payment?.status !== "CREATED") {
      throw new ConflictException("This booking is not awaiting payment.");
    }
    if (!booking.hold || booking.hold.status !== "ACTIVE" || booking.hold.expiresAt <= new Date()) {
      throw new ConflictException("The inventory hold has expired. Create a new booking to recheck availability.");
    }
    if (!booking.payment) throw new ConflictException("The booking has no payment record.");
    if (booking.payment.providerOrderId) {
      return {
        orderId: booking.payment.providerOrderId,
        amount: Number(booking.payment.amountMinor),
        currency: booking.payment.currency,
        keyId: env.RAZORPAY_KEY_ID,
        testMode: true,
      };
    }

    const client = this.razorpayClient();
    const amount = Number(booking.payment.amountMinor);
    if (!Number.isSafeInteger(amount)) throw new ConflictException("The payment amount is outside the supported range.");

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
    if (claim.count !== 1) throw new ConflictException("Payment order creation is already in progress. Retry shortly.");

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
      await this.audit.record({ actorId: actor.id, action: "payment.test_order_created", resource: "payment", resourceId: booking.payment.id });
      return { orderId: order.id, amount: order.amount, currency: order.currency, keyId: env.RAZORPAY_KEY_ID, testMode: true };
    } catch {
      await this.prisma.payment.updateMany({
        where: { id: booking.payment.id, orderCreationToken: token },
        data: { status: "REVIEW_REQUIRED", orderCreationToken: null, orderCreationExpiresAt: null },
      });
      throw new ServiceUnavailableException("The test payment order could not be confirmed. Check the provider dashboard before retrying.");
    }
  }

  async verifyCheckout(actor: AuthenticatedActor, input: {
    bookingId: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) {
    if (actor.role !== "GUEST") throw new ForbiddenException("Only the guest who created this booking can verify its payment.");
    const booking = await this.prisma.booking.findFirst({
      where: { id: input.bookingId, guestId: actor.id },
      include: { payment: true, hold: true },
    });
    if (!booking || !booking.payment) throw new NotFoundException("Booking or payment not found.");
    if (booking.mode !== "INSTANT") throw new ConflictException("Payment verification is disabled for owner-approval bookings.");
    if (!booking.payment.providerOrderId || booking.payment.providerOrderId !== input.razorpay_order_id) {
      throw new UnauthorizedException("The payment order does not match this booking.");
    }
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keySecret || !verifyCheckoutSignature(input.razorpay_order_id, input.razorpay_payment_id, input.razorpay_signature, keySecret)) {
      throw new UnauthorizedException("Payment signature verification failed.");
    }

    const client = this.razorpayClient();
    let providerPayment = await client.payments.fetch(input.razorpay_payment_id) as unknown as RazorpayPaymentEntity;
    this.assertPaymentMatchesBooking(providerPayment, input.razorpay_order_id, Number(booking.payment.amountMinor), booking.currency);

    if (providerPayment.status === "authorized" && env.RAZORPAY_CAPTURE_AUTHORIZED) {
      providerPayment = await client.payments.capture(
        input.razorpay_payment_id,
        Number(booking.payment.amountMinor),
        booking.currency,
      ) as unknown as RazorpayPaymentEntity;
      this.assertPaymentMatchesBooking(providerPayment, input.razorpay_order_id, Number(booking.payment.amountMinor), booking.currency);
    }

    if (providerPayment.status !== "captured" && providerPayment.captured !== true) {
      if (providerPayment.status === "authorized") {
        await this.prisma.payment.update({
          where: { id: booking.payment.id },
          data: { providerPaymentId: input.razorpay_payment_id, status: PaymentStatus.AUTHORIZED },
        });
      }
      return { verified: true, paymentStatus: providerPayment.status ?? "unknown", bookingStatus: booking.status };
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

  async receiveWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventId: string | undefined) {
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
      throw new UnauthorizedException("Webhook payload is invalid.");
    }
    if (!event.event || event.event.length > 100) throw new UnauthorizedException("Webhook event type is invalid.");

    const payloadHash = createHash("sha256").update(rawBody).digest("hex");
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const record = await tx.paymentWebhookEvent.create({
          data: { providerEventId: eventId, eventType: event.event!, payloadHash },
        });
        const entity = event.payload?.payment?.entity;
        let bookingStatus: string | undefined;

        if (entity?.id && entity.order_id && Number.isSafeInteger(entity.amount) && entity.currency) {
          if (event.event === "payment.captured" || event.event === "order.paid") {
            bookingStatus = await this.recordCapturedPayment({
              orderId: entity.order_id,
              paymentId: entity.id,
              amount: entity.amount!,
              currency: entity.currency,
              source: "verified_webhook",
              transaction: tx,
            });
          } else if (event.event === "payment.authorized" || event.event === "payment.failed") {
            await this.recordNonFinalPaymentEvent(tx, entity, event.event);
          }
        }

        await tx.paymentWebhookEvent.update({
          where: { id: record.id },
          data: { status: entity ? "PROCESSED" : "IGNORED", processedAt: new Date() },
        });
        return { received: true, bookingStatus };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return result;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const duplicate = await this.prisma.paymentWebhookEvent.findUnique({
          where: { providerEventId: eventId },
          select: { id: true },
        });
        if (duplicate) return { received: true, duplicate: true };
      }
      throw error;
    }
  }

  private async recordCapturedPayment(input: {
    orderId: string;
    paymentId: string;
    amount: number;
    currency: string;
    source: string;
    transaction?: Prisma.TransactionClient;
  }): Promise<string> {
    const perform = async (tx: Prisma.TransactionClient) => {
      const payment = await tx.payment.findFirst({
        where: { providerOrderId: input.orderId },
        include: { booking: { include: { hold: { include: { lines: true } } } } },
      });
      if (!payment) return "UNMATCHED_PAYMENT_REVIEW";
      if (payment.amountMinor !== BigInt(input.amount) || payment.currency !== input.currency) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "REVIEW_REQUIRED", providerPaymentId: input.paymentId } });
        await tx.booking.update({ where: { id: payment.bookingId }, data: { status: "PAYMENT_REVIEW_REQUIRED" } });
        await tx.auditLog.create({ data: { action: "payment.amount_mismatch", resource: "payment", resourceId: payment.id, metadata: { source: input.source } } });
        return "PAYMENT_REVIEW_REQUIRED";
      }
      if (payment.status === "CAPTURED" && payment.booking.status === "CONFIRMED") return "CONFIRMED";

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "CAPTURED", providerPaymentId: input.paymentId, capturedAt: new Date() },
      });

      const booking = payment.booking;
      const hold = booking.hold;
      if (booking.mode !== "INSTANT") {
        await tx.booking.update({ where: { id: booking.id }, data: { status: "PAYMENT_REVIEW_REQUIRED" } });
        await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, fromStatus: booking.status, toStatus: "PAYMENT_REVIEW_REQUIRED", reason: "Owner-approval payment policy is not approved." } });
        await tx.auditLog.create({ data: { action: "payment.owner_approval_review_required", resource: "booking", resourceId: booking.id, metadata: { source: input.source } } });
        return "PAYMENT_REVIEW_REQUIRED";
      }

      if (booking.status === "CANCELLED" || booking.status === "EXPIRED" || !hold || hold.status !== "ACTIVE" || hold.expiresAt <= new Date()) {
        if (booking.status !== "PAYMENT_REVIEW_REQUIRED") {
          await tx.booking.update({ where: { id: booking.id }, data: { status: "PAYMENT_REVIEW_REQUIRED" } });
          await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, fromStatus: booking.status, toStatus: "PAYMENT_REVIEW_REQUIRED", reason: "Captured payment arrived after the inventory hold was unavailable." } });
        }
        await tx.auditLog.create({ data: { action: "payment.captured_after_hold", resource: "booking", resourceId: booking.id, metadata: { source: input.source } } });
        return "PAYMENT_REVIEW_REQUIRED";
      }

      const inventory = await tx.inventoryDay.findMany({
        where: { OR: hold.lines.map((line) => ({ roomTypeId: line.roomTypeId, date: line.date })) },
        select: { roomTypeId: true, date: true, heldUnits: true },
      });
      const inventoryByNight = new Map(inventory.map((night) => [`${night.roomTypeId}:${night.date.toISOString()}`, night]));
      const holdsStillPresent = hold.lines.length > 0 && hold.lines.every((line) => {
        const night = inventoryByNight.get(`${line.roomTypeId}:${line.date.toISOString()}`);
        return night !== undefined && night.heldUnits >= line.units;
      });
      if (!holdsStillPresent) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "REVIEW_REQUIRED", providerPaymentId: input.paymentId } });
        await tx.booking.update({ where: { id: booking.id }, data: { status: "PAYMENT_REVIEW_REQUIRED" } });
        await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, fromStatus: booking.status, toStatus: "PAYMENT_REVIEW_REQUIRED", reason: "Captured payment could not be reconciled with all inventory holds." } });
        await tx.auditLog.create({ data: { action: "payment.inventory_revalidation_failed", resource: "booking", resourceId: booking.id, metadata: { source: input.source } } });
        return "PAYMENT_REVIEW_REQUIRED";
      }

      for (const line of hold.lines) {
        const updated = await tx.inventoryDay.updateMany({
          where: { roomTypeId: line.roomTypeId, date: line.date, heldUnits: { gte: line.units } },
          data: { heldUnits: { decrement: line.units }, reservedUnits: { increment: line.units }, version: { increment: 1 } },
        });
        if (updated.count !== 1) {
          throw new ConflictException("Inventory changed during payment reconciliation; retry the verified event.");
        }
      }

      await tx.inventoryHold.update({ where: { id: hold.id }, data: { status: "CONSUMED" } });
      await tx.booking.update({ where: { id: booking.id }, data: { status: "CONFIRMED" } });
      await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, fromStatus: booking.status, toStatus: "CONFIRMED", reason: "Server verified captured payment and inventory." } });
      await tx.auditLog.create({ data: { action: "booking.confirmed", resource: "booking", resourceId: booking.id, metadata: { source: input.source } } });
      return "CONFIRMED";
    };

    if (input.transaction) return perform(input.transaction);
    return this.prisma.$transaction(perform, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async recordNonFinalPaymentEvent(
    tx: Prisma.TransactionClient,
    entity: RazorpayPaymentEntity,
    eventType: string,
  ): Promise<void> {
    const orderId = entity.order_id;
    const paymentId = entity.id;
    if (!orderId || !paymentId) return;
    const payment = await tx.payment.findFirst({ where: { providerOrderId: orderId } });
    if (!payment || (payment.status !== "CREATED" && payment.status !== "AUTHORIZED")) return;
    if (Number.isSafeInteger(entity.amount) && (payment.amountMinor !== BigInt(entity.amount!) || payment.currency !== entity.currency)) {
      await tx.payment.update({ where: { id: payment.id }, data: { status: "REVIEW_REQUIRED", providerPaymentId: paymentId } });
      return;
    }
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        providerPaymentId: paymentId,
        status: eventType === "payment.authorized" ? "AUTHORIZED" : "FAILED",
      },
    });
  }

  private assertPaymentMatchesBooking(payment: RazorpayPaymentEntity, orderId: string, amount: number, currency: string): void {
    if (payment.order_id !== orderId || payment.amount !== amount || payment.currency !== currency) {
      throw new UnauthorizedException("The provider payment does not match the server-created order.");
    }
  }

  private razorpayClient(): Razorpay {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new ServiceUnavailableException("Razorpay test credentials are not configured.");
    }
    return new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
  }
}
