import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import { CloudinaryService } from "../cloudinary/cloudinary.service.js";
import { validatePropertyImage, type UploadFileInput } from "../cloudinary/image-validation.js";
import { AuditService } from "../common/audit.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type {
  InventoryRangeInput,
  PropertyCreateInput,
  PropertySearchInput,
  PropertyPolicyUpdateInput,
  PropertyUpdateInput,
  RoomTypeCreateInput,
  RoomTypeUpdateInput,
} from "./property.schemas.js";

function asDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);
  return `${base || "property"}-${randomBytes(3).toString("hex")}`;
}

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async search(input: PropertySearchInput) {
    const include = {
      images: { orderBy: { sortOrder: "asc" as const }, take: 1 },
      roomTypes: {
        where: {
          isActive: true,
          maxGuests: { gte: input.guests },
          ...(input.minPriceMinor !== undefined || input.maxPriceMinor !== undefined
            ? {
                basePriceMinor: {
                  ...(input.minPriceMinor !== undefined ? { gte: input.minPriceMinor } : {}),
                  ...(input.maxPriceMinor !== undefined ? { lte: input.maxPriceMinor } : {}),
                },
              }
            : {}),
        },
        select: { basePriceMinor: true, currency: true },
      },
    };
    const from = input.checkIn ? asDate(input.checkIn) : null;
    const to = input.checkOut ? asDate(input.checkOut) : null;
    const nights = from && to ? Math.round((to.getTime() - from.getTime()) / 86_400_000) : null;
    const cityCondition = input.city
      ? Prisma.sql`AND p."city" ILIKE ${`%${input.city}%`}`
      : Prisma.empty;
    const amenityCondition = input.amenities.length
      ? Prisma.sql`AND p."amenities" @> ARRAY[${Prisma.join(input.amenities)}]::text[]`
      : Prisma.empty;
    const categoryCondition = input.category
      ? Prisma.sql`AND p."category" = ${input.category}::"PropertyCategory"`
      : Prisma.empty;
    const minPriceCondition =
      input.minPriceMinor !== undefined
        ? Prisma.sql`AND rt."basePriceMinor" >= ${input.minPriceMinor}`
        : Prisma.empty;
    const maxPriceCondition =
      input.maxPriceMinor !== undefined
        ? Prisma.sql`AND rt."basePriceMinor" <= ${input.maxPriceMinor}`
        : Prisma.empty;
    const matchingRoom = Prisma.sql`
      rt."isActive" = TRUE
      AND rt."maxGuests" >= ${input.guests}
      ${minPriceCondition}
      ${maxPriceCondition}`;
    const availabilityCondition =
      from && to && nights !== null
        ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM "room_types" rt
          WHERE rt."propertyId" = p."id"
            AND ${matchingRoom}
            AND (
              SELECT COUNT(*) FROM "inventory_days" d
              WHERE d."roomTypeId" = rt."id"
                AND d."date" >= ${from}::date
                AND d."date" < ${to}::date
                AND d."totalUnits" - d."reservedUnits" - d."heldUnits" >= ${input.rooms}
            ) = ${nights}
        )`
        : Prisma.sql`AND EXISTS (
          SELECT 1 FROM "room_types" rt
          WHERE rt."propertyId" = p."id" AND ${matchingRoom}
        )`;
    const sortOrder =
      input.sort === "price_low"
        ? Prisma.sql`"startingPrice" ASC, "city" ASC, "title" ASC`
        : input.sort === "price_high"
          ? Prisma.sql`"startingPrice" DESC, "city" ASC, "title" ASC`
          : Prisma.sql`"city" ASC, "title" ASC`;
    const matches = Prisma.sql`
      SELECT p."id", p."city", p."title", p."category",
        (SELECT MIN(rt."basePriceMinor") FROM "room_types" rt WHERE rt."propertyId" = p."id" AND ${matchingRoom}) AS "startingPrice"
      FROM "properties" p
      WHERE p."status" = 'APPROVED'::"PropertyStatus"
        ${cityCondition}
        ${amenityCondition}
        ${categoryCondition}
        ${availabilityCondition}`;
    const [ids, countRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        WITH matches AS (${matches})
        SELECT "id" FROM matches
        ORDER BY ${sortOrder}
        OFFSET ${(input.page - 1) * input.pageSize}
        LIMIT ${input.pageSize}`),
      this.prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS "count" FROM (${matches}) AS matched_properties`),
    ]);
    const pageProperties = ids.length
      ? await this.prisma.property.findMany({
          where: { id: { in: ids.map((row) => row.id) } },
          include,
        })
      : [];
    const propertiesById = new Map(pageProperties.map((property) => [property.id, property]));
    const rows = ids.flatMap(({ id }) => {
      const property = propertiesById.get(id);
      return property ? [property] : [];
    });
    const total = Number(countRows[0]?.count ?? 0n);

    return {
      items: rows.map((property) => ({
        id: property.id,
        slug: property.slug,
        title: property.title,
        description: property.description,
        city: property.city,
        state: property.state,
        category: property.category,
        amenities: property.amenities,
        bookingMode: property.bookingMode,
        coverImage: property.images[0]?.secureUrl ?? null,
        startingPriceMinor: property.roomTypes.length
          ? property.roomTypes
              .reduce(
                (best, room) => (room.basePriceMinor < best ? room.basePriceMinor : best),
                property.roomTypes[0]!.basePriceMinor,
              )
              .toString()
          : null,
        currency: property.roomTypes[0]?.currency ?? "INR",
      })),
      page: input.page,
      pageSize: input.pageSize,
      total,
    };
  }

  async findPublic(idOrSlug: string, checkIn?: string, checkOut?: string) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idOrSlug);
    const property = await this.prisma.property.findFirst({
      where: { status: "APPROVED", ...(isUuid ? { id: idOrSlug } : { slug: idOrSlug }) },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        roomTypes: {
          where: { isActive: true },
          include: {
            inventoryDays:
              checkIn && checkOut
                ? { where: { date: { gte: asDate(checkIn), lt: asDate(checkOut) } } }
                : false,
          },
        },
        policies: {
          include: { cancellationRules: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    if (!property) throw new NotFoundException("Property not found.");
    return {
      ...property,
      latitude: property.latitude?.toString() ?? null,
      longitude: property.longitude?.toString() ?? null,
      roomTypes: property.roomTypes.map((room) => ({
        ...room,
        basePriceMinor: room.basePriceMinor.toString(),
        availableUnits:
          checkIn && checkOut && room.inventoryDays.length
            ? Math.min(
                ...room.inventoryDays.map(
                  (night) => night.totalUnits - night.reservedUnits - night.heldUnits,
                ),
              )
            : null,
        inventoryDays: undefined,
      })),
    };
  }

  async listMine(actor: AuthenticatedActor) {
    const ownerProfileId = this.ownerId(actor);
    return this.prisma.property.findMany({
      where: { ownerProfileId },
      orderBy: { updatedAt: "desc" },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        roomTypes: true,
        policies: { include: { cancellationRules: { orderBy: { sortOrder: "asc" } } } },
      },
    });
  }

  async create(actor: AuthenticatedActor, input: PropertyCreateInput) {
    const ownerProfileId = this.ownerId(actor);
    const property = await this.prisma.property.create({
      data: {
        ownerProfileId,
        createdById: actor.id,
        title: input.title,
        category: input.category,
        slug: slugify(input.title),
        description: input.description,
        address: input.address,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        timezone: input.timezone,
        latitude: input.latitude,
        longitude: input.longitude,
        amenities: input.amenities,
        bookingMode: input.bookingMode,
      },
    });
    await this.audit.record({
      actorId: actor.id,
      action: "property.created",
      resource: "property",
      resourceId: property.id,
    });
    return property;
  }

  async update(actor: AuthenticatedActor, id: string, input: PropertyUpdateInput) {
    const property = await this.getOwnedProperty(actor, id);
    if (property.status === "PENDING_REVIEW" || property.status === "APPROVED") {
      throw new ConflictException(
        "Withdraw the listing from review before changing its public details.",
      );
    }
    return this.prisma.property.update({ where: { id }, data: input });
  }

  async submit(actor: AuthenticatedActor, id: string) {
    const property = await this.getOwnedProperty(actor, id);
    const owner = await this.prisma.ownerProfile.findUnique({
      where: { id: property.ownerProfileId },
    });
    if (owner?.verificationStatus !== "APPROVED") {
      throw new ConflictException(
        "Owner verification must be approved before submitting a property.",
      );
    }
    const [activeRoomTypes, policies] = await Promise.all([
      this.prisma.roomType.count({ where: { propertyId: id, isActive: true } }),
      this.prisma.propertyPolicy.findUnique({
        where: { propertyId: id },
        include: { cancellationRules: true },
      }),
    ]);
    if (activeRoomTypes === 0) {
      throw new ConflictException(
        "Add at least one active room type before submitting a property.",
      );
    }
    if (
      !policies?.checkInFrom ||
      !policies.checkInUntil ||
      !policies.checkOutBy ||
      policies.cancellationRules.length === 0
    ) {
      throw new ConflictException(
        "Set check-in, check-out, and cancellation terms before submitting a property.",
      );
    }
    const updated = await this.prisma.property.update({
      where: { id },
      data: { status: "PENDING_REVIEW", reviewNote: null, reviewedById: null, reviewedAt: null },
    });
    await this.audit.record({
      actorId: actor.id,
      action: "property.submitted",
      resource: "property",
      resourceId: id,
    });
    return updated;
  }

  async addRoomType(actor: AuthenticatedActor, propertyId: string, input: RoomTypeCreateInput) {
    const property = await this.getOwnedProperty(actor, propertyId);
    if (property.status === "APPROVED" || property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before adding room types.");
    }
    return this.prisma.roomType.create({
      data: {
        propertyId,
        name: input.name,
        description: input.description,
        maxGuests: input.maxGuests,
        bedType: input.bedType,
        bedCount: input.bedCount,
        amenities: input.amenities,
        maxRoomsPerBooking: input.maxRoomsPerBooking,
        basePriceMinor: input.basePriceMinor,
      },
    });
  }

  async withdraw(actor: AuthenticatedActor, propertyId: string) {
    const property = await this.getOwnedProperty(actor, propertyId);
    if (property.status === "DRAFT") {
      throw new ConflictException("This property is already a draft.");
    }
    const updated = await this.prisma.property.update({
      where: { id: propertyId },
      data: { status: "DRAFT", reviewNote: null, reviewedById: null, reviewedAt: null },
    });
    await this.audit.record({
      actorId: actor.id,
      action: "property.withdrawn",
      resource: "property",
      resourceId: propertyId,
    });
    return updated;
  }

  async updateRoomType(actor: AuthenticatedActor, roomTypeId: string, input: RoomTypeUpdateInput) {
    const room = await this.prisma.roomType.findUnique({
      where: { id: roomTypeId },
      include: { property: true },
    });
    if (!room) throw new NotFoundException("Room type not found.");
    if (room.property.ownerProfileId !== this.ownerId(actor)) {
      throw new ForbiddenException("You do not own this room type.");
    }
    if (room.property.status === "APPROVED" || room.property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before changing room details.");
    }
    const updated = await this.prisma.roomType.update({ where: { id: roomTypeId }, data: input });
    await this.audit.record({
      actorId: actor.id,
      action: "room_type.updated",
      resource: "room_type",
      resourceId: roomTypeId,
      metadata: { propertyId: room.propertyId },
    });
    return updated;
  }

  async deactivateRoomType(actor: AuthenticatedActor, roomTypeId: string) {
    const room = await this.prisma.roomType.findUnique({
      where: { id: roomTypeId },
      include: { property: true },
    });
    if (!room) throw new NotFoundException("Room type not found.");
    if (room.property.ownerProfileId !== this.ownerId(actor)) {
      throw new ForbiddenException("You do not own this room type.");
    }
    if (room.property.status === "APPROVED" || room.property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before changing room availability.");
    }
    if (!room.isActive) return { id: room.id, isActive: false };

    const updated = await this.prisma.roomType.update({
      where: { id: roomTypeId },
      data: { isActive: false },
    });
    await this.audit.record({
      actorId: actor.id,
      action: "room_type.deactivated",
      resource: "room_type",
      resourceId: roomTypeId,
      metadata: { propertyId: room.propertyId },
    });
    return updated;
  }

  async activateRoomType(actor: AuthenticatedActor, roomTypeId: string) {
    const room = await this.prisma.roomType.findUnique({
      where: { id: roomTypeId },
      include: { property: true },
    });
    if (!room) throw new NotFoundException("Room type not found.");
    if (room.property.ownerProfileId !== this.ownerId(actor)) {
      throw new ForbiddenException("You do not own this room type.");
    }
    if (room.property.status === "APPROVED" || room.property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before changing room availability.");
    }
    if (room.isActive) return { id: room.id, isActive: true };

    const updated = await this.prisma.roomType.update({
      where: { id: roomTypeId },
      data: { isActive: true },
    });
    await this.audit.record({
      actorId: actor.id,
      action: "room_type.activated",
      resource: "room_type",
      resourceId: roomTypeId,
      metadata: { propertyId: room.propertyId },
    });
    return updated;
  }

  async updatePolicies(
    actor: AuthenticatedActor,
    propertyId: string,
    input: PropertyPolicyUpdateInput,
  ) {
    const property = await this.getOwnedProperty(actor, propertyId);
    if (property.status === "APPROVED" || property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before changing property policies.");
    }

    const { cancellationRules, ...policyData } = input;
    return this.prisma.$transaction(async (tx) => {
      const policy = await tx.propertyPolicy.upsert({
        where: { propertyId },
        create: { propertyId, ...policyData },
        update: policyData,
      });
      await tx.propertyCancellationRule.deleteMany({ where: { propertyPolicyId: policy.id } });
      if (cancellationRules.length) {
        await tx.propertyCancellationRule.createMany({
          data: cancellationRules.map((rule, sortOrder) => ({
            propertyPolicyId: policy.id,
            ...rule,
            sortOrder,
          })),
        });
      }
      const updated = await tx.propertyPolicy.findUniqueOrThrow({
        where: { id: policy.id },
        include: { cancellationRules: { orderBy: { sortOrder: "asc" } } },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "property.policies_updated",
          resource: "property",
          resourceId: propertyId,
          metadata: {
            checkInFrom: input.checkInFrom,
            checkInUntil: input.checkInUntil,
            checkOutBy: input.checkOutBy,
            cancellationRuleCount: cancellationRules.length,
          },
        },
      });
      return updated;
    });
  }

  async addImage(
    actor: AuthenticatedActor,
    propertyId: string,
    file: UploadFileInput | undefined,
    rawAltText?: string,
  ) {
    if (!file) throw new BadRequestException("Choose a property image to upload.");
    const property = await this.getOwnedProperty(actor, propertyId);
    if (property.status === "PENDING_REVIEW" || property.status === "APPROVED") {
      throw new ConflictException(
        "Withdraw the listing from review before changing its photographs.",
      );
    }
    try {
      validatePropertyImage(file);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Property image is invalid.",
      );
    }
    const altText = rawAltText?.trim();
    if (altText && altText.length > 200)
      throw new BadRequestException("Image description must be 200 characters or fewer.");
    const sortOrder = await this.prisma.propertyImage.count({ where: { propertyId } });
    if (sortOrder >= 20) throw new BadRequestException("A property can have up to 20 photographs.");

    const uploaded = await this.cloudinary.uploadPropertyImage(file, propertyId);
    let image;
    try {
      image = await this.prisma.propertyImage.create({
        data: {
          propertyId,
          secureUrl: uploaded.secureUrl,
          publicId: uploaded.publicId,
          altText: altText || null,
          sortOrder,
        },
      });
    } catch (error) {
      await this.cloudinary.deleteImage(uploaded.publicId).catch(() => undefined);
      throw error;
    }
    await this.audit.record({
      actorId: actor.id,
      action: "property.image_uploaded",
      resource: "property_image",
      resourceId: image.id,
      metadata: { propertyId },
    });
    return image;
  }

  async reorderImages(actor: AuthenticatedActor, propertyId: string, imageIds: string[]) {
    const property = await this.getOwnedProperty(actor, propertyId);
    if (property.status === "APPROVED" || property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before changing its photographs.");
    }
    if (new Set(imageIds).size !== imageIds.length) {
      throw new BadRequestException("Each property photograph can appear only once in the order.");
    }
    const images = await this.prisma.propertyImage.findMany({
      where: { propertyId, id: { in: imageIds } },
      select: { id: true },
    });
    if (images.length !== imageIds.length) {
      throw new BadRequestException(
        "The image order must include only this property's photographs.",
      );
    }

    await this.prisma.$transaction(async (tx) => {
      for (const [sortOrder, id] of imageIds.entries()) {
        await tx.propertyImage.update({ where: { id }, data: { sortOrder } });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "property.images_reordered",
          resource: "property",
          resourceId: propertyId,
          metadata: { imageCount: imageIds.length },
        },
      });
    });
    return this.prisma.propertyImage.findMany({
      where: { propertyId },
      orderBy: { sortOrder: "asc" },
    });
  }

  async removeImage(actor: AuthenticatedActor, propertyId: string, imageId: string) {
    const property = await this.getOwnedProperty(actor, propertyId);
    if (property.status === "APPROVED" || property.status === "PENDING_REVIEW") {
      throw new ConflictException("Withdraw the listing before changing its photographs.");
    }
    const image = await this.prisma.propertyImage.findFirst({ where: { id: imageId, propertyId } });
    if (!image) throw new NotFoundException("Property image not found.");
    if (image.publicId) await this.cloudinary.deleteImage(image.publicId);

    await this.prisma.$transaction(async (tx) => {
      await tx.propertyImage.delete({ where: { id: image.id } });
      const remaining = await tx.propertyImage.findMany({
        where: { propertyId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      for (const [sortOrder, remainingImage] of remaining.entries()) {
        await tx.propertyImage.update({ where: { id: remainingImage.id }, data: { sortOrder } });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "property.image_removed",
          resource: "property_image",
          resourceId: image.id,
          metadata: { propertyId },
        },
      });
    });
    return { id: image.id, deleted: true };
  }

  async updateInventory(actor: AuthenticatedActor, roomTypeId: string, input: InventoryRangeInput) {
    const room = await this.prisma.roomType.findUnique({
      where: { id: roomTypeId },
      include: { property: true },
    });
    if (!room) throw new NotFoundException("Room type not found.");
    if (room.property.ownerProfileId !== this.ownerId(actor))
      throw new ForbiddenException("You do not own this room type.");
    if (room.property.status !== "APPROVED")
      throw new ConflictException("Only approved properties can manage sellable inventory.");

    const dates: Date[] = [];
    const start = asDate(input.startDate);
    const end = asDate(input.endDate);
    for (let value = start; value < end; value = new Date(value.getTime() + 86_400_000)) {
      dates.push(new Date(value));
      if (dates.length > 366)
        throw new ConflictException("Inventory updates are limited to 366 nights at a time.");
    }

    await this.prisma.$transaction(
      async (tx) => {
        for (const date of dates) {
          const existing = await tx.inventoryDay.findUnique({
            where: { roomTypeId_date: { roomTypeId, date } },
          });
          if (existing && input.totalUnits < existing.reservedUnits + existing.heldUnits) {
            throw new ConflictException(
              "Inventory cannot be lower than already reserved or held units.",
            );
          }
          await tx.inventoryDay.upsert({
            where: { roomTypeId_date: { roomTypeId, date } },
            create: { roomTypeId, date, totalUnits: input.totalUnits },
            update: { totalUnits: input.totalUnits, version: { increment: 1 } },
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.audit.record({
      actorId: actor.id,
      action: "inventory.updated",
      resource: "room_type",
      resourceId: roomTypeId,
      metadata: { nights: dates.length },
    });
    return { roomTypeId, updatedNights: dates.length };
  }

  async pendingReview() {
    return this.prisma.property.findMany({
      where: { status: "PENDING_REVIEW" },
      orderBy: { createdAt: "asc" },
      include: {
        ownerProfile: { include: { user: { select: { id: true, displayName: true } } } },
        images: true,
        roomTypes: true,
      },
    });
  }

  async review(actor: AuthenticatedActor, id: string, approve: boolean, note: string) {
    const existing = await this.prisma.property.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Property not found.");
    if (existing.status !== "PENDING_REVIEW")
      throw new ConflictException("Only pending listings can be reviewed.");
    const updated = await this.prisma.$transaction(
      async (tx) => {
        const result = await tx.property.update({
          where: { id },
          data: {
            status: approve ? "APPROVED" : "REJECTED",
            reviewedById: actor.id,
            reviewedAt: new Date(),
            reviewNote: note,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: approve ? "property.approved" : "property.rejected",
            resource: "property",
            resourceId: id,
            metadata: { note },
          },
        });
        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return updated;
  }

  private ownerId(actor: AuthenticatedActor): string {
    if (actor.role !== "OWNER" || !actor.ownerProfileId)
      throw new ForbiddenException("An owner profile is required.");
    return actor.ownerProfileId;
  }

  private async getOwnedProperty(actor: AuthenticatedActor, id: string) {
    const property = await this.prisma.property.findFirst({
      where: { id, ownerProfileId: this.ownerId(actor) },
    });
    if (!property) throw new NotFoundException("Property not found.");
    return property;
  }
}
