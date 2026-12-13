import { NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { NotificationsService } from "./notifications.service.js";

const actor = { id: "guest-1", role: "GUEST" as const, ownerProfileId: null };

describe("NotificationsService", () => {
  it("scopes notification listing to the authenticated recipient", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new NotificationsService({ notification: { findMany } } as never);

    await expect(service.listMine(actor)).resolves.toEqual([]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { recipientId: actor.id } }),
    );
  });

  it("rejects attempts to mark another account's notification as read", async () => {
    const prisma = {
      notification: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new NotificationsService(prisma as never);

    await expect(service.markRead(actor, "foreign-notification")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "foreign-notification", recipientId: actor.id, readAt: null },
      }),
    );
  });

  it("treats repeated read requests as idempotent", async () => {
    const service = new NotificationsService({
      notification: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        findFirst: vi.fn().mockResolvedValue({ id: "notice-1" }),
      },
    } as never);

    await expect(service.markRead(actor, "notice-1")).resolves.toEqual({
      id: "notice-1",
      read: true,
    });
  });
});
