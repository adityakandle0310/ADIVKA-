import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { MAX_PROPERTY_IMAGE_BYTES, type UploadFileInput } from "../cloudinary/image-validation.js";
import {
  inventoryRangeSchema,
  propertyCreateSchema,
  propertyImageOrderSchema,
  propertyReviewSchema,
  propertyPolicyUpdateSchema,
  propertySearchSchema,
  propertyUpdateSchema,
  roomTypeCreateSchema,
  roomTypeUpdateSchema,
  type InventoryRangeInput,
  type PropertyCreateInput,
  type PropertySearchInput,
  type PropertyUpdateInput,
  type PropertyPolicyUpdateInput,
  type RoomTypeCreateInput,
  type RoomTypeUpdateInput,
} from "./property.schemas.js";
import { PropertiesService } from "./properties.service.js";

@Controller("properties")
export class PublicPropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  search(@Query(new ZodValidationPipe(propertySearchSchema)) query: PropertySearchInput) {
    return this.properties.search(query);
  }

  @Get(":idOrSlug")
  findOne(
    @Param("idOrSlug") idOrSlug: string,
    @Query("checkIn") checkIn?: string,
    @Query("checkOut") checkOut?: string,
  ) {
    return this.properties.findPublic(idOrSlug, checkIn, checkOut);
  }
}

@Controller("owner/properties")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.OWNER)
export class OwnerPropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  list(@CurrentActor() actor: AuthenticatedActor) {
    return this.properties.listMine(actor);
  }

  @Post()
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(propertyCreateSchema)) body: PropertyCreateInput,
  ) {
    return this.properties.create(actor, body);
  }

  @Patch(":id")
  update(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(propertyUpdateSchema)) body: PropertyUpdateInput,
  ) {
    return this.properties.update(actor, id, body);
  }

  @Post(":id/submit")
  submit(@CurrentActor() actor: AuthenticatedActor, @Param("id") id: string) {
    return this.properties.submit(actor, id);
  }

  @Post(":id/room-types")
  addRoomType(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") propertyId: string,
    @Body(new ZodValidationPipe(roomTypeCreateSchema)) body: RoomTypeCreateInput,
  ) {
    return this.properties.addRoomType(actor, propertyId, body);
  }

  @Patch(":id/withdraw")
  withdraw(@CurrentActor() actor: AuthenticatedActor, @Param("id") propertyId: string) {
    return this.properties.withdraw(actor, propertyId);
  }

  @Patch("room-types/:roomTypeId")
  updateRoomType(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("roomTypeId") roomTypeId: string,
    @Body(new ZodValidationPipe(roomTypeUpdateSchema)) body: RoomTypeUpdateInput,
  ) {
    return this.properties.updateRoomType(actor, roomTypeId, body);
  }

  @Post("room-types/:roomTypeId/deactivate")
  deactivateRoomType(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("roomTypeId") roomTypeId: string,
  ) {
    return this.properties.deactivateRoomType(actor, roomTypeId);
  }

  @Post("room-types/:roomTypeId/activate")
  activateRoomType(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("roomTypeId") roomTypeId: string,
  ) {
    return this.properties.activateRoomType(actor, roomTypeId);
  }

  @Put(":id/policies")
  updatePolicies(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") propertyId: string,
    @Body(new ZodValidationPipe(propertyPolicyUpdateSchema)) body: PropertyPolicyUpdateInput,
  ) {
    return this.properties.updatePolicies(actor, propertyId, body);
  }

  @Post(":id/images")
  @UseInterceptors(
    FileInterceptor("image", {
      limits: { fileSize: MAX_PROPERTY_IMAGE_BYTES, files: 1, fields: 1, parts: 2 },
    }),
  )
  addImage(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") propertyId: string,
    @UploadedFile() file: UploadFileInput | undefined,
    @Body("altText") altText?: string,
  ) {
    return this.properties.addImage(actor, propertyId, file, altText);
  }

  @Put(":id/images/order")
  reorderImages(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") propertyId: string,
    @Body(new ZodValidationPipe(propertyImageOrderSchema)) body: { imageIds: string[] },
  ) {
    return this.properties.reorderImages(actor, propertyId, body.imageIds);
  }

  @Delete(":id/images/:imageId")
  removeImage(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") propertyId: string,
    @Param("imageId") imageId: string,
  ) {
    return this.properties.removeImage(actor, propertyId, imageId);
  }

  @Put("/room-types/:roomTypeId/inventory")
  updateInventory(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("roomTypeId") roomTypeId: string,
    @Body(new ZodValidationPipe(inventoryRangeSchema)) body: InventoryRangeInput,
  ) {
    return this.properties.updateInventory(actor, roomTypeId, body);
  }
}

@Controller("admin/properties")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN)
export class AdminPropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get("pending")
  pending() {
    return this.properties.pendingReview();
  }

  @Post(":id/approve")
  approve(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(propertyReviewSchema)) body: { note: string },
  ) {
    return this.properties.review(actor, id, true, body.note);
  }

  @Post(":id/reject")
  reject(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(propertyReviewSchema)) body: { note: string },
  ) {
    return this.properties.review(actor, id, false, body.note);
  }
}
