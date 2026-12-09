import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthenticationGuard } from "./authentication.guard.js";
import { RolesGuard } from "./roles.guard.js";

@Module({
  controllers: [AuthController],
  providers: [AuthenticationGuard, RolesGuard],
  exports: [AuthenticationGuard, RolesGuard],
})
export class AuthModule {}
