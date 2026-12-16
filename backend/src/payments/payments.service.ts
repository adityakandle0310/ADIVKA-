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

interface RazorpayRefundEntity {
  id?: string;
  payment_id?: string;
  receipt?: string | null;
  amount?: number;
  currency?: string;
  status?: string;
}

interface AdminRefundInput {
  amountMinor?: number;
  reason: string;
}

interface RazorpayWebhookEvent {
  event?: string;
  payload?: {
    payment?: { entity?: RazorpayPaymentEntity };
    refund?: { entity?: RazorpayRefundEntity };
    order?: { entity?: { id?: string; amount?: number; amount_paid?: number; status?: string } };
  };
}

const supportedWebhookEvents = new Set([
  "payment.failed",
  "payment.authorized",
  "payment.captured",
  "order.paid",
  "refund.created",
  "refund.processed",
  "refund.failed",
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
    const now = new Date();
    if (
      booking.status !== "PAYMENT_PENDING" ||
      !booking.payment ||
      (booking.payment.status !== "CREATED" && booking.payment.status !== "FAILED")
    ) {
      throw new ConflictException("This booking is not awaiting payment.");
    }
    if (
      !booking.hold ||
      booking.hold.status !== "ACTIVE" ||
      booking.hold.expiresAt <= now ||
      (booking.mode === "OWNER_APPROVAL" &&
        (!booking.paymentDeadline || booking.paymentDeadline <= now))
    ) {
      throw new ConflictException(
        "The payment window or inventory hold has expired. Create a new booking to recheck availability.",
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

    let providerOrderId: string;
    let providerOrderAmount = amount;
    let providerOrderCurrency = booking.currency;
    try {
      const order = await client.orders.create({
        amount,
        currency: booking.currency,
        receipt: booking.reference,
        notes: { bookingId: booking.id },
      });
      providerOrderId = order.id;
      providerOrderAmount = Number(order.amount);
      providerOrderCurrency = order.currency;
    } catch {
      await this.prisma.payment.updateMany({
        where: { id: booking.payment.id, orderCreationToken: token },
        data: { status: "REVIEW_REQUIRED", orderCreationToken: null, orderCreationExpiresAt: null },
      });
      throw new ServiceUnavailableException(
        "The test payment order could not be confirmed. Check the provider dashboard before retrying.",
      );
    }
    const orderSaved = await this.prisma.payment.updateMany({
      where: { id: booking.payment.id, orderCreationToken: token },
      data: {
        providerOrderId,
        orderCreationToken: null,
        orderCreationExpiresAt: null,
      },
    });
    if (orderSaved.count !== 1)
      throw new ConflictException("Payment order creation was superseded. Retry shortly.");

    const current = await this.prisma.booking.findFirst({
      where: { id: booking.id, guestId: actor.id },
      include: { payment: true, hold: true },
    });
    const checkedAt = new Date();
    if (
      !current ||
      current.status !== "PAYMENT_PENDING" ||
      !current.payment ||
      current.payment.providerOrderId === null ||
      !current.hold ||
      current.hold.status !== "ACTIVE" ||
      current.hold.expiresAt <= checkedAt ||
      (current.mode === "OWNER_APPROVAL" &&
        (!current.paymentDeadline || current.paymentDeadline <= checkedAt))
    ) {
      throw new ConflictException("The payment window expired while preparing checkout.");
    }
    await this.audit.record({
      actorId: actor.id,
      action: "payment.test_order_created",
      resource: "payment",
      resourceId: booking.payment.id,
    });
    return {
      orderId: current.payment.providerOrderId,
      amount: providerOrderAmount,
      currency: providerOrderCurrency,
      keyId: env.RAZORPAY_KEY_ID,
      testMode: true,
    };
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
    if (
      booking.mode === "OWNER_APPROVAL" &&
      (booking.status !== "PAYMENT_PENDING" ||
        !booking.paymentDeadline ||
        booking.paymentDeadline <= new Date())
    ) {
      throw new ConflictException("The owner-approved payment window has expired.");
    }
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
    if (
      !["CREATED", "AUTHORIZED", "FAILED", "EXPIRED", "CAPTURED", "REVIEW_REQUIRED"].includes(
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

  async listAdminPaymentReviews(
    actor: AuthenticatedActor,
    input: {
      page: number;
      pageSize: number;
      status?:
        | "CREATED"
        | "AUTHORIZED"
        | "CAPTURED"
        | "FAILED"
        | "EXPIRED"
        | "REFUND_PENDING"
        | "PARTIALLY_REFUNDED"
        | "REFUNDED"
        | "REVIEW_REQUIRED";
      search?: string;
    },
  ) {
    this.assertAdmin(actor);
    const search = input.search?.trim();
    const where = {
      booking: {
        status: "PAYMENT_REVIEW_REQUIRED" as const,
        ...(search
          ? {
              OR: [
                { reference: { contains: search, mode: "insensitive" as const } },
                { property: { title: { contains: search, mode: "insensitive" as const } } },
                { guest: { displayName: { contains: search, mode: "insensitive" as const } } },
              ],
            }
          : {}),
      },
      ...(input.status ? { status: input.status } : {}),
    } satisfies Prisma.PaymentWhereInput;
    const [total, items] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: {
          id: true,
          provider: true,
          providerOrderId: true,
          providerPaymentId: true,
          amountMinor: true,
          currency: true,
          status: true,
          capturedAt: true,
          createdAt: true,
          updatedAt: true,
          booking: {
            select: {
              id: true,
              reference: true,
              status: true,
              checkIn: true,
              checkOut: true,
              totalMinor: true,
              currency: true,
              guest: { select: { id: true, displayName: true } },
              property: { select: { title: true } },
            },
          },
        },
      }),
    ]);
    return {
      items,
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    };
  }

  async getAdminPaymentDetail(actor: AuthenticatedActor, paymentId: string) {
    this.assertAdmin(actor);
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        booking: {
          include: {
            guest: { select: { id: true, displayName: true } },
            property: { select: { title: true } },
            hold: { select: { status: true, expiresAt: true } },
            statusHistory: { orderBy: { createdAt: "desc" }, take: 20 },
          },
        },
        refunds: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!payment) throw new NotFoundException("Payment not found.");
    const auditHistory = await this.prisma.auditLog.findMany({
      where: {
        OR: [
          { resource: "payment", resourceId: payment.id },
          { resource: "booking", resourceId: payment.bookingId },
          ...payment.refunds.map((refund) => ({ resource: "refund", resourceId: refund.id })),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { ...payment, auditHistory };
  }

  async reviewAdminPayment(actor: AuthenticatedActor, paymentId: string, reason: string) {
    this.assertAdmin(actor);
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: true },
    });
    if (!payment) throw new NotFoundException("Payment not found.");
    if (payment.provider !== "RAZORPAY")
      throw new ConflictException("Payment review is available only for Razorpay payments.");
    if (payment.booking.status !== "PAYMENT_REVIEW_REQUIRED")
      throw new ConflictException("This booking is not awaiting payment review.");
    if (!payment.providerPaymentId || !payment.providerOrderId)
      throw new ConflictException(
        "The provider payment cannot be safely matched to this booking yet. Check the provider dashboard and reconcile its payment reference first.",
      );
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "admin.payment_review_started",
        resource: "payment",
        resourceId: payment.id,
        metadata: { reason },
      },
    });

    const client = this.razorpayClient();
    let providerPayment = (await client.payments.fetch(
      payment.providerPaymentId,
    )) as unknown as RazorpayPaymentEntity;
    if (providerPayment.id !== payment.providerPaymentId)
      throw new UnauthorizedException("The provider returned a different payment.");
    if (providerPayment.order_id !== payment.providerOrderId) {
      if (providerPayment.order_id !== null && providerPayment.order_id !== undefined)
        throw new UnauthorizedException("The provider payment belongs to a different order.");
      const orderPayments = await client.orders.fetchPayments(payment.providerOrderId);
      const associated = orderPayments.items.find(
        (candidate) => candidate.id === payment.providerPaymentId,
      ) as unknown as RazorpayPaymentEntity | undefined;
      if (!associated)
        throw new UnauthorizedException("The provider payment could not be matched to this order.");
      providerPayment = { ...associated, ...providerPayment, order_id: payment.providerOrderId };
    }

    let bookingStatus: string = payment.booking.status;
    let paymentStatus: string = payment.status;
    let decision = "provider_not_captured";
    if (
      !this.paymentAmountMatchesBooking(
        providerPayment,
        Number(payment.amountMinor),
        payment.currency,
      )
    ) {
      await this.markPaymentForReview(
        payment.id,
        payment.bookingId,
        "Administrator review found a provider amount or currency mismatch.",
        "payment.admin_review_mismatch",
        "admin_payment_review",
        undefined,
        payment.providerPaymentId,
      );
      paymentStatus = "REVIEW_REQUIRED";
      decision = "amount_or_currency_mismatch";
    } else if (providerPayment.status === "captured" || providerPayment.captured === true) {
      bookingStatus = await this.recordCapturedPayment({
        orderId: payment.providerOrderId,
        paymentId: payment.providerPaymentId,
        amount: providerPayment.amount!,
        currency: providerPayment.currency!,
        source: "admin_payment_review",
      });
      paymentStatus = bookingStatus === "PAYMENT_REVIEW_REQUIRED" ? paymentStatus : "CAPTURED";
      decision = bookingStatus === "CONFIRMED" ? "confirmed_with_active_hold" : "hold_unavailable";
    } else {
      decision = providerPayment.status ?? "provider_status_unknown";
    }

    const current = await this.prisma.payment.findUnique({
      where: { id: payment.id },
      select: { status: true, booking: { select: { status: true } } },
    });
    paymentStatus = current?.status ?? paymentStatus;
    bookingStatus = current?.booking.status ?? bookingStatus;
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "admin.payment_reviewed",
        resource: "payment",
        resourceId: payment.id,
        metadata: {
          reason,
          providerStatus: providerPayment.status ?? "unknown",
          decision,
          paymentStatus,
          bookingStatus,
        },
      },
    });
    return { paymentId: payment.id, paymentStatus, bookingStatus, decision };
  }

  async createAdminRefund(
    actor: AuthenticatedActor,
    paymentId: string,
    input: AdminRefundInput,
    idempotencyKey: string,
  ) {
    this.assertAdmin(actor);
    if (!idempotencyKey || idempotencyKey.length < 10 || idempotencyKey.length > 120)
      throw new BadRequestException("A valid Idempotency-Key header is required.");
    const requestHash = createHash("sha256")
      .update(
        JSON.stringify({ paymentId, amountMinor: input.amountMinor ?? null, reason: input.reason }),
      )
      .digest("hex");
    const prior = await this.prisma.refund.findUnique({
      where: { idempotencyKey },
      include: { payment: true },
    });
    if (prior) {
      if (prior.idempotencyHash !== requestHash)
        throw new ConflictException(
          "The idempotency key was already used for another refund request.",
        );
      return this.resumeAdminRefund(actor, prior.id);
    }

    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: true },
    });
    if (!payment) throw new NotFoundException("Payment not found.");
    if (payment.provider !== "RAZORPAY")
      throw new ConflictException("Refunds are available only for Razorpay payments.");
    if (
      !["CAPTURED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REVIEW_REQUIRED"].includes(
        payment.status,
      ) ||
      !payment.providerPaymentId
    )
      throw new ConflictException("Only a verified captured payment can be refunded.");
    await this.verifyCapturedProviderPayment(payment);

    let refundId: string;
    try {
      const reserveRefund = () =>
        this.prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM payments WHERE id = ${payment.id}::uuid FOR UPDATE`;
            const raced = await tx.refund.findUnique({
              where: { idempotencyKey },
              include: { payment: true },
            });
            if (raced) {
              if (raced.idempotencyHash !== requestHash)
                throw new ConflictException(
                  "The idempotency key was already used for another refund request.",
                );
              return raced;
            }
            const current = await tx.payment.findUnique({
              where: { id: payment.id },
              include: { booking: { include: { property: { select: { title: true } } } } },
            });
            if (
              !current ||
              current.provider !== "RAZORPAY" ||
              current.providerPaymentId !== payment.providerPaymentId ||
              !["CAPTURED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REVIEW_REQUIRED"].includes(
                current.status,
              )
            )
              throw new ConflictException(
                "The payment changed during refund review. Refresh and retry.",
              );
            const occupied = await tx.refund.findMany({
              where: {
                paymentId: payment.id,
                status: { in: ["REQUESTED", "PENDING_REVIEW", "SUBMITTED", "PROCESSED"] },
              },
              select: { amountMinor: true },
            });
            const reserved = occupied.reduce((sum, refund) => sum + refund.amountMinor, 0n);
            const captured = current.amountMinor;
            const remaining = captured - reserved;
            if (remaining <= 0n)
              throw new ConflictException("No refundable balance remains for this payment.");
            const amountMinor =
              input.amountMinor === undefined ? remaining : BigInt(input.amountMinor);
            if (amountMinor <= 0n || amountMinor > remaining)
              throw new BadRequestException(
                "The refund amount exceeds the remaining refundable balance.",
              );

            const newRefundId = randomUUID();
            const refund = await tx.refund.create({
              data: {
                id: newRefundId,
                bookingId: current.bookingId,
                paymentId: current.id,
                amountMinor,
                currency: current.currency,
                status: "SUBMITTED",
                reason: input.reason,
                requestedById: actor.id,
                idempotencyKey,
                idempotencyHash: requestHash,
              },
            });
            await tx.payment.update({
              where: { id: current.id },
              data: { status: "REFUND_PENDING" },
            });
            await tx.auditLog.create({
              data: {
                actorId: actor.id,
                action: "admin.refund_submitted",
                resource: "refund",
                resourceId: refund.id,
                metadata: {
                  paymentId: current.id,
                  bookingId: current.bookingId,
                  amountMinor: amountMinor.toString(),
                  currency: current.currency,
                  reason: input.reason,
                  status: "SUBMITTED",
                },
              },
            });
            await this.createRefundNotification(
              tx,
              current.booking,
              refund.id,
              "SUBMITTED",
              amountMinor,
            );
            return refund;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      let created: Awaited<ReturnType<typeof reserveRefund>> | undefined;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          created = await reserveRefund();
          break;
        } catch (error) {
          const isSerializationConflict =
            error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
          if (!isSerializationConflict || attempt === 3) throw error;
          await new Promise<void>((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
        }
      }
      if (!created) throw new ConflictException("The refund balance could not be reserved.");
      refundId = created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const duplicate = await this.prisma.refund.findUnique({
          where: { idempotencyKey },
          select: { id: true, idempotencyHash: true },
        });
        if (duplicate) {
          if (duplicate.idempotencyHash !== requestHash)
            throw new ConflictException(
              "The idempotency key was already used for another refund request.",
            );
          return this.resumeAdminRefund(actor, duplicate.id);
        }
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")
        throw new ConflictException(
          "A refund request is already being processed. Retry with the same key.",
        );
      throw error;
    }
    return this.resumeAdminRefund(actor, refundId);
  }

  async reconcileAdminRefund(actor: AuthenticatedActor, refundId: string) {
    this.assertAdmin(actor);
    return this.reconcileRefundFromProvider(actor, refundId);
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
          if (event.event?.startsWith("refund.")) {
            handled = await this.applyRefundWebhook(tx, event);
          } else if (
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
      if (
        payment.booking.status === "PAYMENT_REVIEW_REQUIRED" &&
        input.source !== "admin_payment_review"
      )
        return "PAYMENT_REVIEW_REQUIRED";

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "CAPTURED", providerPaymentId: input.paymentId, capturedAt: new Date() },
      });

      const booking = payment.booking;
      const hold = booking.hold;
      const reviewRecovery =
        input.source === "admin_payment_review" && booking.status === "PAYMENT_REVIEW_REQUIRED";
      const ownerPaymentWindowExpired =
        booking.mode === "OWNER_APPROVAL" &&
        (!booking.paymentDeadline || booking.paymentDeadline <= new Date());
      if (
        (booking.status !== "PAYMENT_PENDING" && !reviewRecovery) ||
        !hold ||
        hold.status !== "ACTIVE" ||
        hold.expiresAt <= new Date() ||
        ownerPaymentWindowExpired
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
    const booking = await tx.booking.findUnique({
      where: { id: payment.bookingId },
      include: { hold: true },
    });
    if (!booking) return "IGNORED";
    const ownerApprovalWindowClosed =
      booking.mode === "OWNER_APPROVAL" &&
      (booking.status !== "PAYMENT_PENDING" ||
        !booking.paymentDeadline ||
        booking.paymentDeadline <= new Date());
    const activeHold = booking.hold?.status === "ACTIVE" && booking.hold.expiresAt > new Date();
    if (eventType === "payment.failed" && (ownerApprovalWindowClosed || !activeHold))
      return "IGNORED";
    if (eventType === "payment.authorized" && (ownerApprovalWindowClosed || !activeHold)) {
      if (payment.status === "EXPIRED" || ownerApprovalWindowClosed || !activeHold) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { providerPaymentId: paymentId, status: "REVIEW_REQUIRED" },
        });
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
              reason:
                "Provider authorization arrived after the payment window or inventory hold closed.",
            },
          });
        }
        await tx.auditLog.create({
          data: {
            action: "payment.authorized_after_hold",
            resource: "booking",
            resourceId: booking.id,
          },
        });
        return "REVIEW_REQUIRED";
      }
      return "IGNORED";
    }
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        providerPaymentId: paymentId,
        status: eventType === "payment.authorized" ? "AUTHORIZED" : "FAILED",
      },
    });
    if (eventType === "payment.failed") {
      if (booking?.status === "PAYMENT_PENDING") {
        const bookingWithProperty = await tx.booking.findUnique({
          where: { id: payment.bookingId },
          include: { property: { select: { title: true } } },
        });
        if (!bookingWithProperty) return "APPLIED";
        await tx.notification.createMany({
          data: bookingNotificationRecipients({
            bookingId: bookingWithProperty.id,
            type: "PAYMENT_FAILED",
            guestId: bookingWithProperty.guestId,
            ownerUserId: null,
            reference: bookingWithProperty.reference,
            propertyTitle: bookingWithProperty.property.title,
            checkIn: bookingWithProperty.checkIn.toISOString().slice(0, 10),
            checkOut: bookingWithProperty.checkOut.toISOString().slice(0, 10),
            totalMinor: bookingWithProperty.totalMinor.toString(),
            currency: bookingWithProperty.currency,
          }),
          skipDuplicates: true,
        });
      }
    }
    return "APPLIED";
  }

  private assertAdmin(actor: AuthenticatedActor): void {
    if (actor.role !== "ADMIN") throw new ForbiddenException("Administrator access is required.");
  }

  private async verifyCapturedProviderPayment(payment: {
    id: string;
    provider: string;
    providerOrderId: string | null;
    amountMinor: bigint;
    currency: string;
    providerPaymentId: string | null;
  }): Promise<void> {
    if (payment.provider !== "RAZORPAY")
      throw new ConflictException("Refunds are available only for Razorpay payments.");
    if (!payment.providerPaymentId)
      throw new ConflictException("The provider payment reference is missing.");
    const providerPayment = (await this.razorpayClient().payments.fetch(
      payment.providerPaymentId,
    )) as unknown as RazorpayPaymentEntity;
    if (providerPayment.id !== payment.providerPaymentId)
      throw new UnauthorizedException("The provider returned a different payment.");
    if (providerPayment.order_id !== payment.providerOrderId)
      throw new UnauthorizedException("The provider payment belongs to a different order.");
    if (providerPayment.status !== "captured" && providerPayment.captured !== true)
      throw new ConflictException("Razorpay has not verified this payment as captured.");
    if (
      !this.paymentAmountMatchesBooking(
        providerPayment,
        Number(payment.amountMinor),
        payment.currency,
      )
    )
      throw new ConflictException(
        "The provider capture amount or currency differs from the recorded payment. Refund review is blocked until reconciled.",
      );
  }

  private async resumeAdminRefund(actor: AuthenticatedActor, refundId: string) {
    this.assertAdmin(actor);
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      include: { payment: { include: { booking: true } } },
    });
    if (!refund) throw new NotFoundException("Refund not found.");
    if (["PROCESSED", "FAILED", "REJECTED"].includes(refund.status)) return refund;

    if (!refund.providerRefundId) {
      const client = this.razorpayClient(this.providerRefundIdempotencyKey(refund.id));
      let created: RazorpayRefundEntity;
      try {
        created = (await client.payments.refund(refund.payment.providerPaymentId!, {
          amount: Number(refund.amountMinor),
          speed: "normal",
          receipt: refund.id,
          notes: { bookingId: refund.bookingId, refundId: refund.id },
        })) as unknown as RazorpayRefundEntity;
      } catch {
        // The provider may have accepted the request before the connection failed. Keep the
        // balance reserved and let a same-key retry or reconciliation discover the result.
        throw new ServiceUnavailableException(
          "Razorpay refund status is uncertain. The amount remains reserved; retry with the same key or reconcile the refund.",
        );
      }
      if (!this.providerRefundMatches(created, refund, refund.payment.providerPaymentId!))
        throw new ServiceUnavailableException(
          "Razorpay returned refund details that could not be safely matched. The amount remains reserved for reconciliation.",
        );
      await this.prisma.refund.update({
        where: { id: refund.id },
        data: { providerRefundId: created.id },
      });
    }
    return this.reconcileRefundFromProvider(actor, refund.id);
  }

  private async reconcileRefundFromProvider(actor: AuthenticatedActor, refundId: string) {
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      include: { payment: true },
    });
    if (!refund) throw new NotFoundException("Refund not found.");
    if (["PROCESSED", "FAILED", "REJECTED"].includes(refund.status)) return refund;
    if (!refund.payment.providerPaymentId)
      throw new ConflictException("The refund has no verified provider payment reference.");

    const client = this.razorpayClient();
    let providerRefund: RazorpayRefundEntity | undefined;
    try {
      if (refund.providerRefundId) {
        providerRefund = (await client.payments.fetchRefund(
          refund.payment.providerPaymentId,
          refund.providerRefundId,
        )) as unknown as RazorpayRefundEntity;
      } else {
        const list = await client.payments.fetchMultipleRefund(refund.payment.providerPaymentId, {
          count: 100,
          skip: 0,
        });
        providerRefund = (list.items as unknown as RazorpayRefundEntity[]).find(
          (item) => item.receipt === refund.id,
        );
      }
    } catch {
      throw new ServiceUnavailableException("Razorpay refund status could not be retrieved.");
    }
    if (!providerRefund) return { ...refund, reconciliation: "provider_record_not_found" };
    if (!this.providerRefundMatches(providerRefund, refund, refund.payment.providerPaymentId))
      throw new ConflictException("The provider refund does not match this payment and amount.");

    const status = this.providerRefundStatus(providerRefund.status);
    if (!status) throw new ConflictException("Razorpay returned an unsupported refund status.");
    const updated = await this.prisma.$transaction(
      (tx) => this.applyVerifiedRefundState(tx, refund.id, providerRefund!, status, actor.id),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return updated;
  }

  private async applyRefundWebhook(
    tx: Prisma.TransactionClient,
    event: RazorpayWebhookEvent,
  ): Promise<boolean> {
    const entity = event.payload?.refund?.entity;
    if (
      !entity?.id ||
      typeof entity.payment_id !== "string" ||
      !Number.isSafeInteger(entity.amount) ||
      typeof entity.currency !== "string"
    )
      return false;
    const eventStatus =
      event.event === "refund.processed"
        ? "PROCESSED"
        : event.event === "refund.failed"
          ? "FAILED"
          : event.event === "refund.created"
            ? "SUBMITTED"
            : undefined;
    if (!eventStatus) return false;
    if (event.event === "refund.processed" && entity.status !== "processed") return false;
    if (event.event === "refund.failed" && entity.status !== "failed") return false;

    let refund = await tx.refund.findUnique({
      where: { providerRefundId: entity.id },
      include: { payment: true },
    });
    if (
      !refund &&
      entity.receipt &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        entity.receipt,
      )
    ) {
      refund = await tx.refund.findUnique({
        where: { id: entity.receipt },
        include: { payment: true },
      });
    }
    if (!refund || refund.payment.providerPaymentId !== entity.payment_id) return false;
    if (refund.providerRefundId && refund.providerRefundId !== entity.id) return false;
    if (!this.providerRefundMatches(entity, refund, entity.payment_id)) return false;
    await this.applyVerifiedRefundState(tx, refund.id, entity, eventStatus, null);
    return true;
  }

  private async applyVerifiedRefundState(
    tx: Prisma.TransactionClient,
    refundId: string,
    providerRefund: RazorpayRefundEntity,
    nextStatus: "SUBMITTED" | "PROCESSED" | "FAILED",
    actorId: string | null,
  ) {
    const refund = await tx.refund.findUnique({
      where: { id: refundId },
      include: {
        payment: {
          include: { booking: { include: { property: { select: { title: true } } } } },
        },
      },
    });
    if (!refund) throw new NotFoundException("Refund not found.");
    if (refund.providerRefundId && refund.providerRefundId !== providerRefund.id)
      throw new ConflictException("This refund is already linked to a different provider refund.");
    if (["PROCESSED", "FAILED", "REJECTED"].includes(refund.status)) return refund;
    if (!this.providerRefundMatches(providerRefund, refund, refund.payment.providerPaymentId!))
      throw new ConflictException("The provider refund details do not match the reserved refund.");

    const updated = await tx.refund.update({
      where: { id: refund.id },
      data: { providerRefundId: providerRefund.id, status: nextStatus },
    });
    if (updated.status !== refund.status) {
      await tx.auditLog.create({
        data: {
          actorId,
          action: `refund.${nextStatus.toLowerCase()}`,
          resource: "refund",
          resourceId: refund.id,
          metadata: {
            paymentId: refund.paymentId,
            providerRefundId: providerRefund.id!,
            amountMinor: refund.amountMinor.toString(),
            currency: refund.currency,
            status: nextStatus,
          },
        },
      });
      if (nextStatus === "PROCESSED" || nextStatus === "FAILED")
        await this.createRefundNotification(
          tx,
          refund.payment.booking,
          refund.id,
          nextStatus,
          refund.amountMinor,
        );
    }
    await this.syncPaymentRefundStatus(tx, refund.paymentId, refund.payment.booking.status);
    return updated;
  }

  private async syncPaymentRefundStatus(
    tx: Prisma.TransactionClient,
    paymentId: string,
    bookingStatus: string,
  ): Promise<void> {
    const [payment, refunds] = await Promise.all([
      tx.payment.findUnique({ where: { id: paymentId }, select: { amountMinor: true } }),
      tx.refund.findMany({
        where: { paymentId },
        select: { amountMinor: true, status: true },
      }),
    ]);
    if (!payment) return;
    const processed = refunds
      .filter((refund) => refund.status === "PROCESSED")
      .reduce((sum, refund) => sum + refund.amountMinor, 0n);
    const pending = refunds.some((refund) =>
      ["REQUESTED", "PENDING_REVIEW", "SUBMITTED"].includes(refund.status),
    );
    const status = pending
      ? "REFUND_PENDING"
      : processed >= payment.amountMinor
        ? "REFUNDED"
        : processed > 0n
          ? "PARTIALLY_REFUNDED"
          : bookingStatus === "PAYMENT_REVIEW_REQUIRED"
            ? "REVIEW_REQUIRED"
            : "CAPTURED";
    await tx.payment.update({ where: { id: paymentId }, data: { status } });
  }

  private async createRefundNotification(
    tx: Prisma.TransactionClient,
    booking: {
      id: string;
      guestId: string;
      reference: string;
      currency: string;
      property: { title: string };
    },
    refundId: string,
    status: "SUBMITTED" | "PROCESSED" | "FAILED",
    amountMinor: bigint,
  ): Promise<void> {
    await tx.notification.createMany({
      data: [
        {
          recipientId: booking.guestId,
          type: "PAYMENT_REFUND_UPDATED",
          idempotencyKey: `${refundId}:${status}:${booking.guestId}`,
          payload: {
            refundId,
            status,
            amountMinor: amountMinor.toString(),
            currency: booking.currency,
            bookingReference: booking.reference,
            propertyTitle: booking.property.title,
          },
        },
      ],
      skipDuplicates: true,
    });
  }

  private providerRefundMatches(
    providerRefund: RazorpayRefundEntity,
    refund: { id: string; amountMinor: bigint; currency: string },
    providerPaymentId: string,
  ): boolean {
    return Boolean(
      providerRefund.id &&
      providerRefund.payment_id === providerPaymentId &&
      Number.isSafeInteger(providerRefund.amount) &&
      providerRefund.amount! > 0 &&
      BigInt(providerRefund.amount!) === refund.amountMinor &&
      providerRefund.currency === refund.currency &&
      (!providerRefund.receipt || providerRefund.receipt === refund.id),
    );
  }

  private providerRefundStatus(
    status: string | undefined,
  ): "SUBMITTED" | "PROCESSED" | "FAILED" | undefined {
    if (status === "processed") return "PROCESSED";
    if (status === "failed") return "FAILED";
    if (status === "created" || status === "pending") return "SUBMITTED";
    return undefined;
  }

  private providerRefundIdempotencyKey(refundId: string): string {
    return refundId.replaceAll("-", "");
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

  private razorpayClient(refundIdempotencyKey?: string): Razorpay {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new ServiceUnavailableException("Razorpay test credentials are not configured.");
    }
    const client = new Razorpay({
      key_id: env.RAZORPAY_KEY_ID,
      key_secret: env.RAZORPAY_KEY_SECRET,
    });
    if (refundIdempotencyKey) {
      // The pinned SDK filters request config headers to a short allowlist. Each service call
      // creates its own client, so a request-scoped default safely carries Razorpay's refund key.
      const transport = (
        client as unknown as {
          api: { rq: { defaults: { headers: { common: Record<string, string> } } } };
        }
      ).api.rq;
      transport.defaults.headers.common["X-Refund-Idempotency"] = refundIdempotencyKey;
    }
    return client;
  }
}
