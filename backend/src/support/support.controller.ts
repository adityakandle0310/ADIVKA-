import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { supportTicketSchema, supportUpdateSchema } from "./support.schemas.js";

@Controller("support")
@UseGuards(AuthenticationGuard, RolesGuard)
export class SupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Post("tickets")
  @RequireRoles(UserRole.GUEST, UserRole.OWNER)
  create(@CurrentActor() actor: AuthenticatedActor, @Body(new ZodValidationPipe(supportTicketSchema)) body: { subject: string; message: string }) {
    return this.prisma.supportTicket.create({ data: { userId: actor.id, ...body } });
  }

  @Get("tickets/mine")
  @RequireRoles(UserRole.GUEST, UserRole.OWNER)
  mine(@CurrentActor() actor: AuthenticatedActor) {
    return this.prisma.supportTicket.findMany({ where: { userId: actor.id }, orderBy: { createdAt: "desc" } });
  }
}

@Controller("admin/support/tickets")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.ADMIN, UserRole.SUPPORT)
export class AdminSupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.supportTicket.findMany({ orderBy: { createdAt: "asc" }, include: { user: { select: { id: true, displayName: true } } }, take: 200 });
  }

  @Patch(":id")
  async update(@CurrentActor() actor: AuthenticatedActor, @Param("id") id: string, @Body(new ZodValidationPipe(supportUpdateSchema)) body: { status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED" }) {
    const updated = await this.prisma.supportTicket.update({ where: { id }, data: body });
    await this.prisma.auditLog.create({ data: { actorId: actor.id, action: "support_ticket.status_updated", resource: "support_ticket", resourceId: id, metadata: body } });
    return updated;
  }
}
