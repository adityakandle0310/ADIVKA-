import { ConflictException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { OwnersService } from "./owners.service.js";

const actor = { id: "owner-user", role: "OWNER" as const, ownerProfileId: "profile-1" };

describe("OwnersService profile management", () => {
  it("updates only the authenticated owner's pending profile and audits the change", async () => {
    const profile = {
      id: "profile-1",
      userId: actor.id,
      businessName: "Old name",
      verificationStatus: "NEEDS_INFORMATION",
    };
    const ownerProfile = {
      update: vi.fn().mockResolvedValue({ ...profile, businessName: "New name" }),
    };
    const auditLog = { create: vi.fn().mockResolvedValue({}) };
    const prisma = {
      ownerProfile: { findUnique: vi.fn().mockResolvedValue(profile) },
      $transaction: vi.fn(async (callback: (tx: unknown) => unknown) =>
        callback({ ownerProfile, auditLog }),
      ),
    };
    const service = new OwnersService(prisma as never, {} as never);

    const result = await service.updateMine(actor, "New name");

    expect(result).toMatchObject({ id: profile.id, businessName: "New name" });
    expect(prisma.ownerProfile.findUnique).toHaveBeenCalledWith({ where: { userId: actor.id } });
    expect(ownerProfile.update).toHaveBeenCalledWith({
      where: { id: profile.id },
      data: { businessName: "New name" },
    });
    expect(auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ actorId: actor.id }) }),
    );
  });

  it("locks finalized profiles instead of silently changing reviewed identity data", async () => {
    const prisma = {
      ownerProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: "profile-1",
          businessName: "Verified business",
          verificationStatus: "APPROVED",
        }),
      },
      $transaction: vi.fn(),
    };
    const service = new OwnersService(prisma as never, {} as never);

    await expect(service.updateMine(actor, "Changed name")).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
