import { Controller, Delete, Get, NotFoundException, Param, Post, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { CurrentActor, type AuthenticatedActor } from "../auth/identity.js";
import { RequireRoles } from "../auth/roles.decorator.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { PrismaService } from "../prisma/prisma.service.js";

@Controller("favourites")
@UseGuards(AuthenticationGuard, RolesGuard)
@RequireRoles(UserRole.GUEST)
export class FavouritesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentActor() actor: AuthenticatedActor) {
    return this.prisma.favourite.findMany({
      where: { userId: actor.id, property: { status: "APPROVED" } },
      orderBy: { createdAt: "desc" },
      include: {
        property: {
          include: {
            images: { orderBy: { sortOrder: "asc" }, take: 1 },
            roomTypes: { where: { isActive: true }, take: 1 },
          },
        },
      },
    });
  }

  @Post(":propertyId")
  async add(@CurrentActor() actor: AuthenticatedActor, @Param("propertyId") propertyId: string) {
    const property = await this.prisma.property.findFirst({
      where: { id: propertyId, status: "APPROVED" },
      select: { id: true },
    });
    if (!property) throw new NotFoundException("Property not found.");
    await this.prisma.favourite.upsert({
      where: { userId_propertyId: { userId: actor.id, propertyId } },
      create: { userId: actor.id, propertyId },
      update: {},
    });
    return { saved: true, propertyId };
  }

  @Delete(":propertyId")
  async remove(@CurrentActor() actor: AuthenticatedActor, @Param("propertyId") propertyId: string) {
    await this.prisma.favourite.deleteMany({ where: { userId: actor.id, propertyId } });
    return { saved: false, propertyId };
  }
}
