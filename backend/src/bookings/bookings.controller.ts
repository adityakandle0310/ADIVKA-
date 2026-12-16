import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { BookingsService } from "./bookings.service.js";
import {
  cancellationSchema,
  createBookingSchema,
  type CreateBookingInput,
} from "./booking.schemas.js";

@Controller("bookings")
@UseGuards(AuthenticationGuard, RolesGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @RequireRoles(UserRole.GUEST)
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(createBookingSchema)) body: CreateBookingInput,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      throw new BadRequestException("A valid Idempotency-Key header is required.");
    }
    return this.bookings.create(actor, body, idempotencyKey);
  }

  @Get("mine")
  @RequireRoles(UserRole.GUEST)
  listMine(@CurrentActor() actor: AuthenticatedActor) {
    return this.bookings.listMine(actor);
  }

  @Get("owner")
  @RequireRoles(UserRole.OWNER)
  ownerBookings(@CurrentActor() actor: AuthenticatedActor) {
    return this.bookings.ownerBookings(actor);
  }

  @Post(":id/approve")
  @RequireRoles(UserRole.OWNER, UserRole.ADMIN)
  approveOwnerRequest(@CurrentActor() actor: AuthenticatedActor, @Param("id") id: string) {
    return this.bookings.approveOwnerRequest(actor, id);
  }

  @Post(":id/reject")
  @RequireRoles(UserRole.OWNER, UserRole.ADMIN)
  rejectOwnerRequest(@CurrentActor() actor: AuthenticatedActor, @Param("id") id: string) {
    return this.bookings.rejectOwnerRequest(actor, id);
  }

  @Get(":id")
  @RequireRoles(UserRole.GUEST)
  getMine(@CurrentActor() actor: AuthenticatedActor, @Param("id") id: string) {
    return this.bookings.findMine(actor, id);
  }

  @Post(":id/cancel")
  @RequireRoles(UserRole.GUEST)
  cancel(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(cancellationSchema)) body: { reason: string },
  ) {
    return this.bookings.cancel(actor, id, body.reason);
  }
}
