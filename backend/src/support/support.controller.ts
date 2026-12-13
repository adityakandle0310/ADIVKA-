import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import {
  supportMessageSchema,
  supportTicketSchema,
  supportUpdateSchema,
} from "./support.schemas.js";
import { SupportService } from "./support.service.js";

@Controller("support")
@UseGuards(AuthenticationGuard, RolesGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post("tickets")
  @RequireRoles(UserRole.GUEST, UserRole.OWNER)
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(supportTicketSchema)) body: { subject: string; message: string },
  ) {
    return this.support.createTicket(actor, body);
  }

  @Get("tickets/mine")
  @RequireRoles(UserRole.GUEST, UserRole.OWNER)
  mine(@CurrentActor() actor: AuthenticatedActor) {
    return this.support.listMine(actor);
  }

  @Post("tickets/:id/messages")
  @RequireRoles(UserRole.GUEST, UserRole.OWNER)
  reply(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(supportMessageSchema)) body: { message: string },
  ) {
    return this.support.replyFromUser(actor, id, body);
  }
}

@Controller("admin/support/tickets")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN, UserRole.SUPPORT)
export class AdminSupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  list() {
    return this.support.listForSupport();
  }

  @Post(":id/messages")
  async reply(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(supportMessageSchema)) body: { message: string },
  ) {
    return this.support.replyFromSupport(actor, id, body);
  }

  @Patch(":id")
  update(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(supportUpdateSchema))
    body: { status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED" },
  ) {
    return this.support.updateStatus(actor, id, body);
  }
}
