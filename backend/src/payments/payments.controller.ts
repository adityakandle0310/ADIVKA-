import {
  Body,
  Controller,
  Headers,
  Param,
  Post,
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
import { reconcilePaymentSchema, verifyPaymentSchema } from "./payment.schemas.js";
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
