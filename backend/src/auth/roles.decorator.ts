import { SetMetadata } from "@nestjs/common";
import type { UserRole } from "../generated/prisma/client.js";

export const REQUIRED_ROLES = "requiredRoles";
export const RequireRoles = (...roles: UserRole[]) => SetMetadata(REQUIRED_ROLES, roles);
