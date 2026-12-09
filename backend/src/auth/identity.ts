import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { UserRole } from "../generated/prisma/client.js";

export interface AuthenticatedActor {
  id: string;
  role: UserRole;
  ownerProfileId: string | null;
}

export interface AuthenticatedRequest {
  actor?: AuthenticatedActor;
}

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedActor | undefined => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.actor;
  },
);
