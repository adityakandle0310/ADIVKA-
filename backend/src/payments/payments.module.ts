import { Module } from "@nestjs/common";
import {
  AdminPaymentsController,
  AdminRefundsController,
  PaymentsController,
  RazorpayWebhookController,
} from "./payments.controller.js";
import { PaymentsService } from "./payments.service.js";

@Module({
  controllers: [
    PaymentsController,
    AdminPaymentsController,
    AdminRefundsController,
    RazorpayWebhookController,
  ],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
