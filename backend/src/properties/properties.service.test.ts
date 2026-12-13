import { ConflictException, ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { PropertiesService } from "./properties.service.js";

const owner = { id: "owner-user", role: "OWNER" as const, ownerProfileId: "profile-1" };

describe("PropertiesService owner management", () => {
  it("rejects room edits that target a different owner's property", async () => {
    const prisma = {
      roomType: {
        findUnique: vi.fn().mockResolvedValue({
          id: "room-1",
          propertyId: "property-2",
          property: { ownerProfileId: "another-profile", status: "DRAFT" },
        }),
        update: vi.fn(),
      },
    };
    const service = new PropertiesService(prisma as never, {} as never, {} as never);

    await expect(
      service.updateRoomType(owner, "room-1", { name: "Changed" }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.roomType.update).not.toHaveBeenCalled();
  });

  it("soft-deactivates a room without deleting its booking references", async () => {
    const room = {
      id: "room-1",
      propertyId: "property-1",
      isActive: true,
      property: { ownerProfileId: "profile-1", status: "DRAFT" },
    };
    const prisma = {
      roomType: {
        findUnique: vi.fn().mockResolvedValue(room),
        update: vi.fn().mockResolvedValue({ ...room, isActive: false }),
        delete: vi.fn(),
      },
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const service = new PropertiesService(prisma as never, audit as never, {} as never);

    await expect(service.deactivateRoomType(owner, room.id)).resolves.toMatchObject({
      isActive: false,
    });
    expect(prisma.roomType.update).toHaveBeenCalledWith({
      where: { id: room.id },
      data: { isActive: false },
    });
    expect(prisma.roomType.delete).not.toHaveBeenCalled();
  });

  it("requires published policies and active rooms before listing submission", async () => {
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      ownerProfile: { findUnique: vi.fn().mockResolvedValue({ verificationStatus: "APPROVED" }) },
      roomType: { count: vi.fn().mockResolvedValue(1) },
      propertyPolicy: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const service = new PropertiesService(prisma as never, {} as never, {} as never);

    await expect(service.submit(owner, "property-1")).rejects.toBeInstanceOf(ConflictException);
  });

  it("keeps owner-approval listings from being published without the approved payment lifecycle", async () => {
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          bookingMode: "OWNER_APPROVAL",
          status: "DRAFT",
        }),
      },
      ownerProfile: { findUnique: vi.fn() },
    };
    const service = new PropertiesService(prisma as never, {} as never, {} as never);

    await expect(service.submit(owner, "property-1")).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.ownerProfile.findUnique).not.toHaveBeenCalled();
  });

  it("reorders only the complete set of images owned by the property", async () => {
    const ordered = [{ id: "image-b" }, { id: "image-a" }];
    const propertyImage = {
      findMany: vi
        .fn()
        .mockResolvedValueOnce([{ id: "image-a" }, { id: "image-b" }])
        .mockResolvedValueOnce(ordered),
      update: vi.fn().mockResolvedValue({}),
    };
    const auditLog = { create: vi.fn().mockResolvedValue({}) };
    const prisma = {
      property: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: "property-1", ownerProfileId: "profile-1", status: "DRAFT" }),
      },
      propertyImage,
      $transaction: vi.fn(async (callback: (tx: unknown) => unknown) =>
        callback({ propertyImage, auditLog }),
      ),
    };
    const service = new PropertiesService(prisma as never, {} as never, {} as never);

    await expect(
      service.reorderImages(owner, "property-1", ["image-b", "image-a"]),
    ).resolves.toEqual(ordered);
    expect(propertyImage.update).toHaveBeenNthCalledWith(1, {
      where: { id: "image-b" },
      data: { sortOrder: 0 },
    });
    expect(propertyImage.update).toHaveBeenNthCalledWith(2, {
      where: { id: "image-a" },
      data: { sortOrder: 1 },
    });
  });

  it("does not remove an image belonging to another property", async () => {
    const propertyImage = { findFirst: vi.fn().mockResolvedValue(null), delete: vi.fn() };
    const cloudinary = { deleteImage: vi.fn() };
    const prisma = {
      property: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: "property-1", ownerProfileId: "profile-1", status: "DRAFT" }),
      },
      propertyImage,
    };
    const service = new PropertiesService(prisma as never, {} as never, cloudinary as never);

    await expect(service.removeImage(owner, "property-1", "foreign-image")).rejects.toThrow(
      "Property image not found.",
    );
    expect(cloudinary.deleteImage).not.toHaveBeenCalled();
    expect(propertyImage.delete).not.toHaveBeenCalled();
  });
});
