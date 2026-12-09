import { Module } from "@nestjs/common";
import { PaymentsController, RazorpayWebhookController } from "./payments.controller.js";
import { PaymentsService } from "./payments.service.js";

@Module({
  controllers: [PaymentsController, RazorpayWebhookController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
