import { ConflictException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "../auth/identity.js";
import { SupportService } from "./support.service.js";

const guest = { id: "guest-1", role: "GUEST", ownerProfileId: null } as AuthenticatedActor;
const supportAgent = {
  id: "support-1",
  role: "SUPPORT",
  ownerProfileId: null,
} as AuthenticatedActor;

function supportMocks() {
  const tx = {
    supportTicket: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    supportMessage: { create: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  const prisma = {
    supportTicket: { findMany: vi.fn() },
    $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  return { prisma, tx };
}

describe("support conversations", () => {
  it("creates the ticket and first message together with an audit record", async () => {
    const { prisma, tx } = supportMocks();
    const created = {
      id: "ticket-1",
      subject: "Booking question",
      messages: [{ body: "I need help with my booking." }],
    };
    tx.supportTicket.create.mockResolvedValue(created);
    const service = new SupportService(prisma as never);

    await expect(
      service.createTicket(guest, {
        subject: "Booking question",
        message: "I need help with my booking.",
      }),
    ).resolves.toBe(created);

    expect(tx.supportTicket.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: guest.id,
          messages: {
            create: {
              authorId: guest.id,
              authorRole: guest.role,
              body: "I need help with my booking.",
            },
          },
        }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "support_ticket.created", resourceId: created.id }),
      }),
    );
  });

  it("scopes requester replies to the owning user and reopens resolved tickets", async () => {
    const { prisma, tx } = supportMocks();
    const ticket = { id: "ticket-1", userId: guest.id, status: "RESOLVED" };
    const thread = { ...ticket, messages: [{ body: "Following up, thank you." }] };
    tx.supportTicket.findFirst.mockResolvedValue(ticket);
    tx.supportTicket.update.mockResolvedValue({ ...ticket, status: "OPEN" });
    tx.supportTicket.findUnique.mockResolvedValue(thread);
    const service = new SupportService(prisma as never);

    await expect(
      service.replyFromUser(guest, ticket.id, { message: "Following up, thank you." }),
    ).resolves.toBe(thread);

    expect(tx.supportTicket.findFirst).toHaveBeenCalledWith({
      where: { id: ticket.id, userId: guest.id },
    });
    expect(tx.supportTicket.update).toHaveBeenCalledWith({
      where: { id: ticket.id },
      data: { status: "OPEN" },
    });
    expect(tx.supportMessage.create).toHaveBeenCalledWith({
      data: {
        ticketId: ticket.id,
        authorId: guest.id,
        authorRole: guest.role,
        body: "Following up, thank you.",
      },
    });
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it("does not let a requester read or reply to another user's ticket", async () => {
    const { prisma, tx } = supportMocks();
    tx.supportTicket.findFirst.mockResolvedValue(null);
    const service = new SupportService(prisma as never);

    await expect(
      service.replyFromUser(guest, "other-ticket", { message: "Please update this request." }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.supportMessage.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it("blocks replies to closed or resolved tickets unless the request is reopened", async () => {
    const { prisma, tx } = supportMocks();
    tx.supportTicket.findUnique.mockResolvedValue({ id: "ticket-1", status: "CLOSED" });
    const service = new SupportService(prisma as never);

    await expect(
      service.replyFromSupport(supportAgent, "ticket-1", { message: "Here is an update." }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.supportMessage.create).not.toHaveBeenCalled();
  });

  it("audits support status changes in the same transaction", async () => {
    const { prisma, tx } = supportMocks();
    tx.supportTicket.findUnique.mockResolvedValue({ id: "ticket-1", status: "OPEN" });
    tx.supportTicket.update.mockResolvedValue({ id: "ticket-1", status: "IN_PROGRESS" });
    const service = new SupportService(prisma as never);

    await expect(
      service.updateStatus(supportAgent, "ticket-1", { status: "IN_PROGRESS" }),
    ).resolves.toMatchObject({ status: "IN_PROGRESS" });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ metadata: { previous: "OPEN", next: "IN_PROGRESS" } }),
      }),
    );
  });
});
