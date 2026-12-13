import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { AuthenticatedActor } from "../auth/identity.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type {
  SupportMessageInput,
  SupportTicketInput,
  SupportUpdateInput,
} from "./support.schemas.js";

const messagesInclude = {
  messages: {
    orderBy: { createdAt: "asc" as const },
    include: { author: { select: { id: true, displayName: true, role: true } } },
  },
};

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  createTicket(actor: AuthenticatedActor, input: SupportTicketInput) {
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.create({
        data: {
          userId: actor.id,
          subject: input.subject,
          message: input.message,
          messages: { create: { authorId: actor.id, authorRole: actor.role, body: input.message } },
        },
        include: messagesInclude,
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "support_ticket.created",
          resource: "support_ticket",
          resourceId: ticket.id,
          metadata: { authorRole: actor.role },
        },
      });
      return ticket;
    });
  }

  listMine(actor: AuthenticatedActor) {
    return this.prisma.supportTicket.findMany({
      where: { userId: actor.id },
      orderBy: { updatedAt: "desc" },
      include: messagesInclude,
    });
  }

  replyFromUser(actor: AuthenticatedActor, ticketId: string, input: SupportMessageInput) {
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.findFirst({
        where: { id: ticketId, userId: actor.id },
      });
      if (!ticket) throw new NotFoundException("Support ticket not found.");
      if (ticket.status === "CLOSED")
        throw new ConflictException("Closed support requests cannot receive new messages.");

      const nextStatus = ticket.status === "RESOLVED" ? "OPEN" : ticket.status;
      if (nextStatus !== ticket.status) {
        await tx.supportTicket.update({ where: { id: ticketId }, data: { status: nextStatus } });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "support_ticket.status_updated",
            resource: "support_ticket",
            resourceId: ticketId,
            metadata: { previous: ticket.status, next: nextStatus, reason: "requester_replied" },
          },
        });
      }
      await tx.supportMessage.create({
        data: { ticketId, authorId: actor.id, authorRole: actor.role, body: input.message },
      });
      await tx.supportTicket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "support_ticket.message_added",
          resource: "support_ticket",
          resourceId: ticketId,
          metadata: { authorRole: actor.role },
        },
      });
      return tx.supportTicket.findUnique({ where: { id: ticketId }, include: messagesInclude });
    });
  }

  listForSupport() {
    return this.prisma.supportTicket.findMany({
      orderBy: { updatedAt: "asc" },
      include: { user: { select: { id: true, displayName: true } }, ...messagesInclude },
      take: 200,
    });
  }

  replyFromSupport(actor: AuthenticatedActor, ticketId: string, input: SupportMessageInput) {
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId } });
      if (!ticket) throw new NotFoundException("Support ticket not found.");
      if (ticket.status !== "OPEN" && ticket.status !== "IN_PROGRESS") {
        throw new ConflictException("Reopen this support request before replying.");
      }
      await tx.supportMessage.create({
        data: { ticketId, authorId: actor.id, authorRole: actor.role, body: input.message },
      });
      await tx.supportTicket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "support_ticket.message_added",
          resource: "support_ticket",
          resourceId: ticketId,
          metadata: { authorRole: actor.role },
        },
      });
      return tx.supportTicket.findUnique({ where: { id: ticketId }, include: messagesInclude });
    });
  }

  updateStatus(actor: AuthenticatedActor, ticketId: string, input: SupportUpdateInput) {
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId } });
      if (!ticket) throw new NotFoundException("Support ticket not found.");
      if (ticket.status === input.status) return ticket;

      const updated = await tx.supportTicket.update({ where: { id: ticketId }, data: input });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "support_ticket.status_updated",
          resource: "support_ticket",
          resourceId: ticketId,
          metadata: { previous: ticket.status, next: updated.status },
        },
      });
      return updated;
    });
  }
}
