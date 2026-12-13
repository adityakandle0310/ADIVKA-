import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { CommissionsService } from "./commissions.service.js";
import {
  createCommissionRuleSchema,
  deactivateCommissionRuleSchema,
} from "./commission.schemas.js";

@Controller("admin/commissions/rules")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN)
export class AdminCommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  @Get()
  list() {
    return this.commissions.listRules();
  }

  @Post()
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createCommissionRuleSchema))
    body: Parameters<CommissionsService["createRule"]>[1],
  ) {
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      throw new BadRequestException("A valid Idempotency-Key header is required.");
    }
    return this.commissions.createRule(actor, body, idempotencyKey);
  }

  @Patch(":id/deactivate")
  deactivate(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(deactivateCommissionRuleSchema)) body: { reason: string },
  ) {
    return this.commissions.deactivateRule(actor, id, body.reason);
  }
}
