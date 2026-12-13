import { Injectable, NotFoundException } from "@nestjs/common";
import type { AuthenticatedActor } from "../auth/identity.js";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  listMine(actor: AuthenticatedActor) {
    return this.prisma.notification.findMany({
      where: { recipientId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, payload: true, readAt: true, createdAt: true },
    });
  }

  async markRead(actor: AuthenticatedActor, notificationId: string) {
    const changed = await this.prisma.notification.updateMany({
      where: { id: notificationId, recipientId: actor.id, readAt: null },
      data: { readAt: new Date() },
    });
    if (changed.count === 1) return { id: notificationId, read: true };

    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, recipientId: actor.id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException("Notification not found.");
    return { id: notificationId, read: true };
  }
}
