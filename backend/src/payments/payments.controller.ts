import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  RawBodyRequest,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import {
  adminPaymentReviewQueueSchema,
  adminPaymentIdSchema,
  adminPaymentReviewSchema,
  adminRefundIdSchema,
  adminRefundSchema,
  reconcilePaymentSchema,
  verifyPaymentSchema,
} from "./payment.schemas.js";
import { PaymentsService } from "./payments.service.js";

@Controller("payments")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.GUEST)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post("bookings/:bookingId/order")
  createOrder(@CurrentActor() actor: AuthenticatedActor, @Param("bookingId") bookingId: string) {
    return this.payments.createTestOrder(actor, bookingId);
  }

  @Post("verify")
  verify(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(verifyPaymentSchema))
    body: Parameters<PaymentsService["verifyCheckout"]>[1],
  ) {
    return this.payments.verifyCheckout(actor, body);
  }

  @Post("bookings/:bookingId/reconcile")
  reconcile(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("bookingId") bookingId: string,
    @Body(new ZodValidationPipe(reconcilePaymentSchema)) body: { paymentId: string },
  ) {
    return this.payments.reconcilePaymentAttempt(actor, bookingId, body.paymentId);
  }
}

@Controller("admin/payments")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN)
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get("review")
  listReviewQueue(
    @CurrentActor() actor: AuthenticatedActor,
    @Query(new ZodValidationPipe(adminPaymentReviewQueueSchema))
    query: Parameters<PaymentsService["listAdminPaymentReviews"]>[1],
  ) {
    return this.payments.listAdminPaymentReviews(actor, query);
  }

  @Get(":paymentId")
  detail(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("paymentId", new ZodValidationPipe(adminPaymentIdSchema)) paymentId: string,
  ) {
    return this.payments.getAdminPaymentDetail(actor, paymentId);
  }

  @Post(":paymentId/review")
  review(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("paymentId", new ZodValidationPipe(adminPaymentIdSchema)) paymentId: string,
    @Body(new ZodValidationPipe(adminPaymentReviewSchema)) body: { reason: string },
  ) {
    return this.payments.reviewAdminPayment(actor, paymentId, body.reason);
  }

  @Post(":paymentId/refunds")
  refund(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("paymentId", new ZodValidationPipe(adminPaymentIdSchema)) paymentId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(adminRefundSchema))
    body: Parameters<PaymentsService["createAdminRefund"]>[2],
  ) {
    if (!idempotencyKey || idempotencyKey.length < 10 || idempotencyKey.length > 120)
      throw new BadRequestException("A valid Idempotency-Key header is required.");
    return this.payments.createAdminRefund(actor, paymentId, body, idempotencyKey);
  }
}

@Controller("admin/refunds")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN)
export class AdminRefundsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(":refundId/reconcile")
  reconcile(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("refundId", new ZodValidationPipe(adminRefundIdSchema)) refundId: string,
  ) {
    return this.payments.reconcileAdminRefund(actor, refundId);
  }
}

@Controller("webhooks")
export class RazorpayWebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Post("razorpay")
  receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers("x-razorpay-signature") signature?: string,
    @Headers("x-razorpay-event-id") eventId?: string,
  ) {
    return this.payments.receiveWebhook(request.rawBody, signature, eventId);
  }
}
