import { ConflictException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { OwnersService } from "./owners.service.js";

const actor = { id: "owner-user", role: "OWNER" as const, ownerProfileId: "profile-1" };
const guest = {
  id: "guest-user",
  role: "GUEST" as const,
  ownerProfileId: null,
};

const admin = {
  id: "admin-user",
  role: "ADMIN" as const,
  ownerProfileId: null,
};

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
  it("creates a pending owner application and changes the user's role", async () => {
    const profile = {
      id: "profile-new",
      userId: guest.id,
      businessName: "ADIVKA Hotels",
      verificationStatus: "PENDING",
    };

    const tx = {
      ownerProfile: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(profile),
      },
      user: { update: vi.fn().mockResolvedValue({ ...guest, role: "OWNER" }) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const prisma = {
      $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const service = new OwnersService(prisma as never, audit as never);

    await expect(service.apply(guest, "ADIVKA Hotels")).resolves.toEqual(profile);

    expect(tx.ownerProfile.create).toHaveBeenCalledWith({
      data: {
        userId: guest.id,
        businessName: "ADIVKA Hotels",
        verificationStatus: "PENDING",
        verificationRecords: { create: { status: "PENDING" } },
      },
    });

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: guest.id },
      data: { role: "OWNER" },
    });

    expect(audit.record).toHaveBeenCalled();
  });

  it("prevents duplicate owner applications", async () => {
    const tx = {
      ownerProfile: {
        findUnique: vi.fn().mockResolvedValue({ id: "existing-profile" }),
        create: vi.fn(),
      },
      user: { update: vi.fn() },
      auditLog: { create: vi.fn() },
    };

    const prisma = {
      $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
    };
    const service = new OwnersService(prisma as never, {} as never);

    await expect(service.apply(guest, "ADIVKA Hotels")).rejects.toThrow(
      "An owner profile already exists",
    );

    expect(tx.ownerProfile.create).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("allows an owner to retrieve their profile and recent verification records", async () => {
    const profile = {
      id: "profile-1",
      userId: actor.id,
      businessName: "ADIVKA Hotels",
      verificationStatus: "PENDING",
      verificationRecords: [],
    };

    const ownerProfile = {
      findUnique: vi.fn().mockResolvedValue(profile),
    };

    const service = new OwnersService({ ownerProfile } as never, {} as never);

    await expect(service.getMine(actor)).resolves.toEqual(profile);

    expect(ownerProfile.findUnique).toHaveBeenCalledWith({
      where: { userId: actor.id },
      include: {
        verificationRecords: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });
  });

  it("lists pending and needs-information applications for admin review", async () => {
    const ownerProfile = {
      findMany: vi.fn().mockResolvedValue([]),
    };

    const service = new OwnersService({ ownerProfile } as never, {} as never);

    await expect(service.pending()).resolves.toEqual([]);

    expect(ownerProfile.findMany).toHaveBeenCalledWith({
      where: {
        verificationStatus: {
          in: ["PENDING", "NEEDS_INFORMATION"],
        },
      },
      orderBy: { createdAt: "asc" },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            email: true,
            phone: true,
          },
        },
        verificationRecords: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    });
  });

  it("approves an owner application and records the admin decision", async () => {
    const profile = {
      id: "profile-1",
      verificationStatus: "PENDING",
    };

    const tx = {
      ownerProfile: {
        update: vi.fn().mockResolvedValue({
          ...profile,
          verificationStatus: "APPROVED",
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    const prisma = {
      ownerProfile: {
        findUnique: vi.fn().mockResolvedValue(profile),
      },
      $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(tx)),
    };

    const service = new OwnersService(prisma as never, {} as never);

    await expect(
      service.review(admin, "profile-1", "APPROVED", "Documents reviewed"),
    ).resolves.toMatchObject({
      verificationStatus: "APPROVED",
    });

    expect(tx.ownerProfile.update).toHaveBeenCalledWith({
      where: { id: "profile-1" },
      data: expect.objectContaining({
        verificationStatus: "APPROVED",
        verificationNote: "Documents reviewed",
        verifiedAt: expect.any(Date),
        verificationRecords: {
          create: expect.objectContaining({
            status: "APPROVED",
            reviewedById: admin.id,
            reviewNote: "Documents reviewed",
            reviewedAt: expect.any(Date),
          }),
        },
      }),
    });

    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it("prevents an admin from reviewing an already finalized application", async () => {
    const prisma = {
      ownerProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: "profile-1",
          verificationStatus: "REJECTED",
        }),
      },
      $transaction: vi.fn(),
    };

    const service = new OwnersService(prisma as never, {} as never);

    await expect(service.review(admin, "profile-1", "APPROVED", "Try again")).rejects.toThrow(
      "already finalized",
    );

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
