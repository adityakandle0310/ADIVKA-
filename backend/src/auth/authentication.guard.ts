import {
  CanActivate,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import { env } from "../config/env.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { AuthenticatedRequest } from "./identity.js";

@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: import("@nestjs/common").ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & AuthenticatedRequest>();

    if (env.NODE_ENV !== "production" && env.DEV_AUTH_ENABLED) {
      const id = request.header("x-dev-user-id");
      if (!id) throw new UnauthorizedException("Select a local development identity first.");
      const user = await this.prisma.user.findUnique({
        where: { id },
        include: { ownerProfile: true },
      });
      if (!user?.isActive)
        throw new UnauthorizedException("Development identity is invalid or disabled.");
      request.actor = {
        id: user.id,
        role: user.role,
        ownerProfileId: user.ownerProfile?.id ?? null,
      };
      return true;
    }

    if (env.NODE_ENV === "production") {
      throw new ServiceUnavailableException(
        "No production identity provider has been approved or configured.",
      );
    }

    throw new UnauthorizedException("No identity provider is configured.");
  }
}
