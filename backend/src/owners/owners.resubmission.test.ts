import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { OwnersService } from "./owners.service.js";

const owner = { id: "owner-user", role: "OWNER" as const, ownerProfileId: "profile-1" };

function harness(profile: unknown, reopenedCount = 1) {
  const updatedProfile = {
    id: "profile-1",
    userId: owner.id,
    businessName: "Revised stays",
    verificationStatus: "PENDING",
    verificationNote: null,
    verifiedAt: null,
    verificationRecords: [{ status: "PENDING" }, { status: "REJECTED" }],
  };
  const tx = {
    ownerProfile: {
      findUnique: vi.fn().mockResolvedValueOnce(profile).mockResolvedValueOnce(updatedProfile),
      updateMany: vi.fn().mockResolvedValue({ count: reopenedCount }),
    },
    ownerVerification: { create: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (transaction: unknown) => unknown) => callback(tx)),
  };
  const service = new OwnersService(prisma as never, {} as never);
  return { service, prisma, tx, updatedProfile };
}

describe("OwnersService application resubmission", () => {
  it.each(["REJECTED", "NEEDS_INFORMATION"] as const)(
    "reopens a %s application with a new pending record and preserved history",
    async (status) => {
      const profile = {
        id: "profile-1",
        userId: owner.id,
        businessName: "Original stays",
        verificationStatus: status,
        verificationNote: "Please revise the application.",
        verifiedAt: null,
      };
      const { service, tx, updatedProfile } = harness(profile);

      await expect(service.resubmit(owner, "Revised stays")).resolves.toEqual(updatedProfile);

      expect(tx.ownerProfile.updateMany).toHaveBeenCalledWith({
        where: {
          id: profile.id,
          userId: owner.id,
          verificationStatus: { in: ["REJECTED", "NEEDS_INFORMATION"] },
        },
        data: {
          businessName: "Revised stays",
          verificationStatus: "PENDING",
          verificationNote: null,
          verifiedAt: null,
        },
      });
      expect(tx.ownerVerification.create).toHaveBeenCalledWith({
        data: { ownerProfileId: profile.id, status: "PENDING" },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorId: owner.id,
          action: "owner.application_resubmitted",
          resourceId: profile.id,
          metadata: { previousStatus: status },
        }),
      });
    },
  );

  it.each(["PENDING", "APPROVED"] as const)(
    "does not allow a %s application to be resubmitted",
    async (status) => {
      const { service, tx } = harness({ id: "profile-1", verificationStatus: status });

      await expect(service.resubmit(owner, "Revised stays")).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.ownerProfile.updateMany).not.toHaveBeenCalled();
      expect(tx.ownerVerification.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    },
  );

  it("rejects a concurrent resubmission after another request has reopened the profile", async () => {
    const { service, tx } = harness({ id: "profile-1", verificationStatus: "REJECTED" }, 0);

    await expect(service.resubmit(owner, "Revised stays")).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.ownerVerification.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it("does not expose resubmission to a non-owner account", async () => {
    const { service, prisma } = harness(null);

    await expect(
      service.resubmit({ ...owner, role: "GUEST", ownerProfileId: null }, "Revised stays"),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns not found when the owner profile is missing", async () => {
    const { service, tx } = harness(null);

    await expect(service.resubmit(owner, "Revised stays")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.ownerProfile.updateMany).not.toHaveBeenCalled();
  });
});
