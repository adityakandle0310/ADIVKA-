import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import {
  ownerApplicationSchema,
  ownerProfileUpdateSchema,
  ownerReviewSchema,
} from "./owner.schemas.js";
import { OwnersService } from "./owners.service.js";

@Controller("owners")
@UseGuards(AuthenticationGuard, RolesGuard)
export class OwnersController {
  constructor(private readonly owners: OwnersService) {}

  @Post("apply")
  @RequireRoles(UserRole.GUEST)
  apply(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(ownerApplicationSchema)) body: { businessName: string },
  ) {
    return this.owners.apply(actor, body.businessName);
  }

  @Get("me")
  @RequireRoles(UserRole.OWNER)
  getMine(@CurrentActor() actor: AuthenticatedActor) {
    return this.owners.getMine(actor);
  }

  @Patch("me")
  @RequireRoles(UserRole.OWNER)
  updateMine(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(ownerProfileUpdateSchema)) body: { businessName: string },
  ) {
    return this.owners.updateMine(actor, body.businessName);
  }

  /** Reopens an eligible owner application and creates a new review-history entry. */
  @Post("me/resubmit")
  @RequireRoles(UserRole.OWNER)
  resubmit(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(ownerProfileUpdateSchema)) body: { businessName: string },
  ) {
    return this.owners.resubmit(actor, body.businessName);
  }
}

@Controller("admin/owners")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN)
export class AdminOwnersController {
  constructor(private readonly owners: OwnersService) {}

  @Get("pending")
  pending() {
    return this.owners.pending();
  }

  @Post(":ownerProfileId/review")
  review(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("ownerProfileId") ownerProfileId: string,
    @Body(new ZodValidationPipe(ownerReviewSchema))
    body: { decision: "APPROVED" | "REJECTED" | "NEEDS_INFORMATION"; note: string },
  ) {
    return this.owners.review(actor, ownerProfileId, body.decision, body.note);
  }
}
