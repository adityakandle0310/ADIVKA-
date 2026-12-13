import { Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from "@nestjs/common";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { NotificationsService } from "./notifications.service.js";

@Controller("notifications")
@UseGuards(AuthenticationGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get("mine")
  listMine(@CurrentActor() actor: AuthenticatedActor) {
    return this.notifications.listMine(actor);
  }

  @Patch(":id/read")
  markRead(
    @CurrentActor() actor: AuthenticatedActor,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.notifications.markRead(actor, id);
  }
}
