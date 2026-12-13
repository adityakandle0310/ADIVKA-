import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { env } from "../config/env.js";
import { CsrfGuard } from "./csrf.guard.js";

function context(request: {
  method: string;
  path: string;
  header: (name: string) => string | undefined;
  session?: { csrfToken?: string };
}): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe("CsrfGuard", () => {
  const guard = new CsrfGuard();

  it("allows safe methods without a CSRF token", () => {
    expect(
      guard.canActivate(
        context({ method: "GET", path: "/api/v1/account", header: () => undefined }),
      ),
    ).toBe(true);
  });

  it("rejects state changes without the trusted origin", () => {
    const request = {
      method: "POST",
      path: "/api/v1/account/change",
      header: (name: string) =>
        name === "origin"
          ? "https://attacker.example"
          : name === "x-csrf-token"
            ? "valid-token"
            : undefined,
      session: { csrfToken: "valid-token" },
    };
    expect(() => guard.canActivate(context(request))).toThrow(ForbiddenException);
  });

  it("requires the per-session token on same-origin state changes", () => {
    const request = {
      method: "POST",
      path: "/api/v1/account/change",
      header: (name: string) =>
        name === "origin" ? env.WEB_ORIGIN : name === "x-csrf-token" ? "wrong-token" : undefined,
      session: { csrfToken: "expected-token" },
    };
    expect(() => guard.canActivate(context(request))).toThrow(ForbiddenException);
  });

  it("allows same-origin state changes with the matching session token", () => {
    const request = {
      method: "POST",
      path: "/api/v1/account/change",
      header: (name: string) =>
        name === "origin" ? env.WEB_ORIGIN : name === "x-csrf-token" ? "expected-token" : undefined,
      session: { csrfToken: "expected-token" },
    };
    expect(guard.canActivate(context(request))).toBe(true);
  });
});
