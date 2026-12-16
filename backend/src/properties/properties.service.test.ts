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

  it("allows an owner-approval listing to be published with valid policies and rooms", async () => {
    const published = { id: "property-1", status: "PENDING_REVIEW" };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          bookingMode: "OWNER_APPROVAL",
          status: "DRAFT",
        }),
        update: vi.fn().mockResolvedValue(published),
      },
      ownerProfile: { findUnique: vi.fn().mockResolvedValue({ verificationStatus: "APPROVED" }) },
      roomType: { count: vi.fn().mockResolvedValue(1) },
      propertyPolicy: {
        findUnique: vi.fn().mockResolvedValue({
          checkInFrom: "14:00",
          checkInUntil: "23:00",
          checkOutBy: "11:00",
          cancellationRules: [{ hoursBeforeCheckIn: 24, refundBasisPoints: 5000 }],
        }),
      },
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const service = new PropertiesService(prisma as never, audit as never, {} as never);

    await expect(service.submit(owner, "property-1")).resolves.toEqual(published);
    expect(prisma.property.update).toHaveBeenCalledWith({
      where: { id: "property-1" },
      data: { status: "PENDING_REVIEW", reviewNote: null, reviewedById: null, reviewedAt: null },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "property.submitted", resourceId: "property-1" }),
    );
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
  it("uploads a valid property image and saves its Cloudinary details", async () => {
    const file = {
      mimetype: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)]),
      size: 12,
    };
    const image = {
      id: "image-1",
      propertyId: "property-1",
      secureUrl: "https://res.cloudinary.com/test/image/upload/photo.jpg",
      publicId: "adivka/properties/property-1/photo",
      altText: "Hotel room",
      sortOrder: 0,
    };
    const propertyImage = {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue(image),
    };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      propertyImage,
    };
    const cloudinary = {
      uploadPropertyImage: vi.fn().mockResolvedValue({
        secureUrl: image.secureUrl,
        publicId: image.publicId,
      }),
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const service = new PropertiesService(prisma as never, audit as never, cloudinary as never);

    await expect(service.addImage(owner, "property-1", file, "Hotel room")).resolves.toEqual(image);

    expect(cloudinary.uploadPropertyImage).toHaveBeenCalledWith(file, "property-1");
    expect(propertyImage.create).toHaveBeenCalledWith({
      data: {
        propertyId: "property-1",
        secureUrl: image.secureUrl,
        publicId: image.publicId,
        altText: "Hotel room",
        sortOrder: 0,
      },
    });
    expect(audit.record).toHaveBeenCalled();
  });

  it("rejects invalid image content before uploading to Cloudinary", async () => {
    const file = {
      mimetype: "image/jpeg",
      buffer: Buffer.from("not a valid jpeg"),
      size: Buffer.from("not a valid jpeg").length,
    };
    const cloudinary = { uploadPropertyImage: vi.fn() };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      propertyImage: { count: vi.fn() },
    };
    const service = new PropertiesService(prisma as never, {} as never, cloudinary as never);

    await expect(service.addImage(owner, "property-1", file)).rejects.toThrow("valid JPEG");

    expect(cloudinary.uploadPropertyImage).not.toHaveBeenCalled();
    expect(prisma.propertyImage.count).not.toHaveBeenCalled();
  });

  it("does not upload more than 20 photographs for a property", async () => {
    const file = {
      mimetype: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)]),
      size: 12,
    };
    const cloudinary = { uploadPropertyImage: vi.fn() };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      propertyImage: { count: vi.fn().mockResolvedValue(20) },
    };
    const service = new PropertiesService(prisma as never, {} as never, cloudinary as never);

    await expect(service.addImage(owner, "property-1", file)).rejects.toThrow(
      "up to 20 photographs",
    );

    expect(cloudinary.uploadPropertyImage).not.toHaveBeenCalled();
  });

  it("removes an uploaded Cloudinary image if database persistence fails", async () => {
    const file = {
      mimetype: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)]),
      size: 12,
    };
    const databaseError = new Error("Database write failed");
    const cloudinary = {
      uploadPropertyImage: vi.fn().mockResolvedValue({
        secureUrl: "https://example.com/photo.jpg",
        publicId: "adivka/properties/property-1/photo",
      }),
      deleteImage: vi.fn().mockResolvedValue(undefined),
    };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      propertyImage: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockRejectedValue(databaseError),
      },
    };
    const service = new PropertiesService(prisma as never, {} as never, cloudinary as never);

    await expect(service.addImage(owner, "property-1", file)).rejects.toBe(databaseError);

    expect(cloudinary.deleteImage).toHaveBeenCalledWith("adivka/properties/property-1/photo");
  });

  it("deletes an owned image from Cloudinary and the database", async () => {
    const image = {
      id: "image-1",
      propertyId: "property-1",
      publicId: "adivka/properties/property-1/photo",
    };
    const propertyImage = {
      findFirst: vi.fn().mockResolvedValue(image),
      delete: vi.fn().mockResolvedValue(image),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    };
    const auditLog = { create: vi.fn().mockResolvedValue({}) };
    const cloudinary = { deleteImage: vi.fn().mockResolvedValue(undefined) };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      propertyImage,
      $transaction: vi.fn(async (callback: (tx: unknown) => unknown) =>
        callback({ propertyImage, auditLog }),
      ),
    };
    const service = new PropertiesService(prisma as never, {} as never, cloudinary as never);

    await expect(service.removeImage(owner, "property-1", "image-1")).resolves.toEqual({
      id: "image-1",
      deleted: true,
    });

    expect(cloudinary.deleteImage).toHaveBeenCalledWith(image.publicId);
    expect(propertyImage.delete).toHaveBeenCalledWith({ where: { id: "image-1" } });
    expect(auditLog.create).toHaveBeenCalled();
  });

  it("preserves the database image record when Cloudinary deletion fails", async () => {
    const image = {
      id: "image-1",
      propertyId: "property-1",
      publicId: "adivka/properties/property-1/photo",
    };
    const propertyImage = {
      findFirst: vi.fn().mockResolvedValue(image),
      delete: vi.fn(),
    };
    const cloudinary = {
      deleteImage: vi.fn().mockRejectedValue(new Error("Cloudinary unavailable")),
    };
    const prisma = {
      property: {
        findFirst: vi.fn().mockResolvedValue({
          id: "property-1",
          ownerProfileId: "profile-1",
          status: "DRAFT",
        }),
      },
      propertyImage,
      $transaction: vi.fn(),
    };
    const service = new PropertiesService(prisma as never, {} as never, cloudinary as never);

    await expect(service.removeImage(owner, "property-1", "image-1")).rejects.toThrow(
      "Cloudinary unavailable",
    );

    expect(propertyImage.delete).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it.each(["PENDING", "REJECTED", "NEEDS_INFORMATION"] as const)(
    "prevents a %s owner from submitting a property",
    async (verificationStatus) => {
      const prisma = {
        property: {
          findFirst: vi.fn().mockResolvedValue({
            id: "property-1",
            ownerProfileId: "profile-1",
            bookingMode: "INSTANT",
            status: "DRAFT",
          }),
        },
        ownerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            verificationStatus,
          }),
        },
        roomType: {
          count: vi.fn(),
        },
        propertyPolicy: {
          findUnique: vi.fn(),
        },
      };

      const service = new PropertiesService(prisma as never, {} as never, {} as never);

      await expect(service.submit(owner, "property-1")).rejects.toThrow(
        "Owner verification must be approved",
      );

      expect(prisma.roomType.count).not.toHaveBeenCalled();
      expect(prisma.propertyPolicy.findUnique).not.toHaveBeenCalled();
    },
  );
});
