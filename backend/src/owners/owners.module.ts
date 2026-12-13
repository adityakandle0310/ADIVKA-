import { Module } from "@nestjs/common";
import { AdminOwnersController, OwnersController } from "./owners.controller.js";
import { OwnersService } from "./owners.service.js";

@Module({
  controllers: [OwnersController, AdminOwnersController],
  providers: [OwnersService],
  exports: [OwnersService],
})
export class OwnersModule {}
