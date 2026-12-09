import { Module } from "@nestjs/common";
import {
  AdminPropertiesController,
  OwnerPropertiesController,
  PublicPropertiesController,
} from "./properties.controller.js";
import { PropertiesService } from "./properties.service.js";
import { CloudinaryModule } from "../cloudinary/cloudinary.module.js";

@Module({
  imports: [CloudinaryModule],
  controllers: [PublicPropertiesController, OwnerPropertiesController, AdminPropertiesController],
  providers: [PropertiesService],
  exports: [PropertiesService],
})
export class PropertiesModule {}
