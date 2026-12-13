import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { CsrfGuard } from "./csrf.guard.js";
import { AuthenticationGuard } from "./authentication.guard.js";
import { EmailDeliveryService } from "./email-delivery.service.js";
import { RolesGuard } from "./roles.guard.js";
import { AuthSessionService } from "./session.service.js";
import { SmsDeliveryService } from "./sms-delivery.service.js";

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthSessionService,
    AuthenticationGuard,
    CsrfGuard,
    EmailDeliveryService,
    RolesGuard,
    SmsDeliveryService,
  ],
  exports: [AuthSessionService, AuthenticationGuard, CsrfGuard, RolesGuard],
})
export class AuthModule {}
