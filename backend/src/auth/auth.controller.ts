import { Controller, Get, NotFoundException } from "@nestjs/common";
import { env } from "../config/env.js";
import { PrismaService } from "../prisma/prisma.service.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("dev-users")
  async developmentUsers(): Promise<Array<{ id: string; name: string; role: string }>> {
    if (env.NODE_ENV === "production" || !env.DEV_AUTH_ENABLED) throw new NotFoundException();
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, displayName: true, role: true },
      orderBy: { role: "asc" },
      take: 10,
    });
    return users.map((user) => ({
      id: user.id,
      name: user.displayName ?? "Local account",
      role: user.role,
    }));
  }
}
