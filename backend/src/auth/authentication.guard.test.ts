import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { AuthenticationGuard } from "./authentication.guard.js";

function context(request: { header: (name: string) => string | undefined }): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe("AuthenticationGuard", () => {
  it("rejects protected requests without a signed-in or development identity", async () => {
    const prisma = { user: { findUnique: vi.fn() } };
    const guard = new AuthenticationGuard(prisma as never);

    await expect(guard.canActivate(context({ header: () => undefined }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown development identity", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(null) } };
    const guard = new AuthenticationGuard(prisma as never);

    await expect(
      guard.canActivate(context({ header: () => "missing-user" })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects inactive accounts even when the identity id is supplied", async () => {
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({ isActive: false, ownerProfile: null }),
      },
    };
    const guard = new AuthenticationGuard(prisma as never);

    await expect(
      guard.canActivate(context({ header: () => "disabled-user" })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
