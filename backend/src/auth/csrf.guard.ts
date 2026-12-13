import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { env } from "../config/env.js";

function equalToken(expected: string, supplied: string): boolean {
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return (
    expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes)
  );
}

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
    if (request.path.endsWith("/webhooks/razorpay")) return true;
    if (env.NODE_ENV !== "production" && env.DEV_AUTH_ENABLED && request.header("x-dev-user-id")) {
      return true;
    }

    if (request.header("origin") !== env.WEB_ORIGIN) {
      throw new ForbiddenException("The request origin is not allowed.");
    }

    const expected = request.session?.csrfToken;
    const supplied = request.header("x-csrf-token");
    if (!expected || !supplied || !equalToken(expected, supplied)) {
      throw new ForbiddenException("CSRF validation failed.");
    }

    return true;
  }
}
