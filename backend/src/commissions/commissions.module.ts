import { Module } from "@nestjs/common";
import { AdminCommissionsController } from "./commissions.controller.js";
import { CommissionsService } from "./commissions.service.js";

@Module({ controllers: [AdminCommissionsController], providers: [CommissionsService] })
export class CommissionsModule {}
