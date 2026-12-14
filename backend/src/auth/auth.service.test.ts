import { beforeEach, describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException, UnauthorizedException } from "@nestjs/common";
import { AuthTokenPurpose, UserRole } from "../generated/prisma/client.js";
import { AuthService } from "./auth.service.js";
import { hashPassword, verifyPassword } from "./password-hashing.js";

vi.mock("./password-hashing.js", () => ({
  hashPassword: vi.fn(async () => "test-password-hash"),
  verifyPassword: vi.fn(async () => true),
}));

const guest = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "guest@example.com",
  phone: null,
  pendingPhone: null,
  displayName: "Test Guest",
  role: UserRole.GUEST,
  passwordHash: "stored-hash",
  authVersion: 1,
  isActive: true,
  emailVerifiedAt: null,
  phoneVerifiedAt: null,
};

const tx = {
  authToken: {
    updateMany: vi.fn(),
  },
  user: {
    updateMany: vi.fn(),
    update: vi.fn(),
  },
};

const prisma = {
  user: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  authToken: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
  },
  $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) =>
    callback(tx),
  ),
};

const email = {
  isConfigured: true,
  send: vi.fn(),
};

const sms = {
  isConfigured: true,
  send: vi.fn(),
};

const service = new AuthService(prisma as never, email as never, sms as never);

describe("AuthService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(hashPassword).mockResolvedValue("test-password-hash");
    vi.mocked(verifyPassword).mockResolvedValue(true);

    email.isConfigured = true;
    sms.isConfigured = true;

    prisma.user.create.mockResolvedValue(guest);
    prisma.user.findUnique.mockResolvedValue(guest);
    prisma.user.update.mockResolvedValue(guest);

    prisma.authToken.findUnique.mockResolvedValue(null);
    prisma.authToken.findFirst.mockResolvedValue(null);
    prisma.authToken.create.mockResolvedValue({ id: "challenge-id" });
    prisma.authToken.updateMany.mockResolvedValue({ count: 1 });
    prisma.authToken.count.mockResolvedValue(0);

    tx.authToken.updateMany.mockResolvedValue({ count: 1 });
    tx.user.updateMany.mockResolvedValue({ count: 1 });
    tx.user.update.mockResolvedValue(guest);
  });

  describe("registration", () => {
    it("normalizes email and creates a guest account", async () => {
      prisma.user.create.mockResolvedValue(guest);

      await service.register({
        email: "  GUEST@EXAMPLE.COM ",
        password: "long-test-password",
        displayName: "Test Guest",
      });

      expect(hashPassword).toHaveBeenCalledWith("long-test-password");
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          email: "guest@example.com",
          role: UserRole.GUEST,
          passwordHash: "test-password-hash",
        }),
      });
    });

    it("rejects duplicate email or phone accounts", async () => {
      prisma.user.create.mockRejectedValue({ code: "P2002" });

      await expect(
        service.register({
          email: "guest@example.com",
          password: "long-test-password",
          displayName: "Test Guest",
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe("login", () => {
    it("authenticates a valid active account", async () => {
      prisma.user.findUnique.mockResolvedValue(guest);

      const result = await service.authenticate({
        email: " GUEST@EXAMPLE.COM ",
        password: "correct-password",
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: "guest@example.com" },
      });
      expect(verifyPassword).toHaveBeenCalledWith("correct-password", "stored-hash");
      expect(result.id).toBe(guest.id);
    });

    it("rejects an incorrect password", async () => {
      vi.mocked(verifyPassword).mockResolvedValue(false);

      await expect(
        service.authenticate({
          email: "guest@example.com",
          password: "wrong-password",
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("rejects inactive accounts", async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...guest,
        isActive: false,
      });

      await expect(
        service.authenticate({
          email: "guest@example.com",
          password: "correct-password",
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("rejects unknown email addresses", async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.authenticate({
          email: "unknown@example.com",
          password: "some-password",
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe("email verification", () => {
    it("rejects an unknown verification token", async () => {
      prisma.authToken.findUnique.mockResolvedValue(null);

      await expect(service.confirmEmail("invalid-token")).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("rejects a token belonging to another purpose", async () => {
      prisma.authToken.findUnique.mockResolvedValue({
        id: "token-id",
        purpose: AuthTokenPurpose.PASSWORD_RECOVERY,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.confirmEmail("some-token")).rejects.toBeInstanceOf(BadRequestException);
    });

    it("consumes a valid token and verifies the matching email", async () => {
      prisma.authToken.findUnique.mockResolvedValue({
        id: "token-id",
        userId: guest.id,
        target: guest.email,
        purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await service.confirmEmail("valid-token");

      expect(prisma.$transaction).toHaveBeenCalledOnce();
      expect(tx.authToken.updateMany).toHaveBeenCalledOnce();
      expect(tx.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: guest.id,
          email: guest.email,
          emailVerifiedAt: null,
        },
        data: expect.objectContaining({
          emailVerifiedAt: expect.any(Date),
        }),
      });
    });
  });

  describe("password recovery", () => {
    it("rejects an unknown recovery token", async () => {
      prisma.authToken.findUnique.mockResolvedValue(null);

      await expect(
        service.completeRecovery("invalid-token", "new-long-password"),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("updates the password and increments authVersion", async () => {
      prisma.authToken.findUnique.mockResolvedValue({
        id: "recovery-token-id",
        userId: guest.id,
        purpose: AuthTokenPurpose.PASSWORD_RECOVERY,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await service.completeRecovery("valid-recovery-token", "new-long-password");

      expect(hashPassword).toHaveBeenCalledWith("new-long-password");
      expect(tx.authToken.updateMany).toHaveBeenCalledOnce();
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: guest.id },
        data: {
          passwordHash: "test-password-hash",
          authVersion: { increment: 1 },
        },
      });
    });
  });

  describe("email verification edge cases", () => {
    it("rejects an expired verification token", async () => {
      prisma.authToken.findUnique.mockResolvedValue({
        id: "expired-token",
        userId: guest.id,
        target: guest.email,
        purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
        consumedAt: null,
        expiresAt: new Date(Date.now() - 60_000),
      });

      await expect(service.confirmEmail("expired-token")).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("rejects an already consumed verification token", async () => {
      prisma.authToken.findUnique.mockResolvedValue({
        id: "used-token",
        userId: guest.id,
        target: guest.email,
        purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
        consumedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.confirmEmail("used-token")).rejects.toBeInstanceOf(BadRequestException);
    });

    it("does not verify email when the token has already been consumed concurrently", async () => {
      prisma.authToken.findUnique.mockResolvedValue({
        id: "race-token",
        userId: guest.id,
        target: guest.email,
        purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      tx.authToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.confirmEmail("race-token")).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.user.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("email delivery", () => {
    it("does not create verification tokens when email is unconfigured", async () => {
      email.isConfigured = false;

      await expect(service.requestEmailVerification(guest.id)).resolves.toBe(false);

      expect(prisma.authToken.create).not.toHaveBeenCalled();
    });

    it("consumes the verification token when email delivery fails", async () => {
      email.send.mockRejectedValue(new Error("Email provider unavailable"));

      await expect(service.requestEmailVerification(guest.id)).resolves.toBe(false);

      expect(prisma.authToken.create).toHaveBeenCalledOnce();
      expect(prisma.authToken.updateMany).toHaveBeenCalled();
    });

    it("rejects verification requests after the hourly limit", async () => {
      prisma.authToken.count.mockResolvedValue(3);

      await expect(service.requestEmailVerification(guest.id)).rejects.toMatchObject({
        status: 429,
      });

      expect(prisma.authToken.create).not.toHaveBeenCalled();
    });
  });

  describe("phone verification", () => {
    it("requires verified email before requesting phone verification", async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...guest,
        emailVerifiedAt: null,
      });

      await expect(
        service.requestPhoneVerification(guest.id, "+919876543210"),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("rejects phone verification when SMS is unconfigured", async () => {
      sms.isConfigured = false;

      await expect(
        service.requestPhoneVerification(guest.id, "+919876543210"),
      ).rejects.toMatchObject({ status: 503 });
    });

    it("rejects a phone number already associated with another account", async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({
          ...guest,
          emailVerifiedAt: new Date(),
        })
        .mockResolvedValueOnce({
          ...guest,
          id: "another-user",
        });

      await expect(
        service.requestPhoneVerification(guest.id, "+919876543210"),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("rejects phone verification requests after the hourly limit", async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({
          ...guest,
          emailVerifiedAt: new Date(),
        })
        .mockResolvedValueOnce(null);
      prisma.authToken.count.mockResolvedValue(3);

      await expect(
        service.requestPhoneVerification(guest.id, "+919876543210"),
      ).rejects.toMatchObject({ status: 429 });

      expect(prisma.authToken.create).not.toHaveBeenCalled();
    });

    it("clears the pending phone challenge when SMS delivery fails", async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({
          ...guest,
          emailVerifiedAt: new Date(),
        })
        .mockResolvedValueOnce(null);
      sms.send.mockRejectedValue(new Error("SMS provider unavailable"));

      await expect(
        service.requestPhoneVerification(guest.id, "+919876543210"),
      ).rejects.toMatchObject({ status: 503 });

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: guest.id,
          pendingPhone: "+919876543210",
        },
        data: { pendingPhone: null },
      });
    });

    it("rejects an unknown phone challenge", async () => {
      prisma.authToken.findFirst.mockResolvedValue(null);

      await expect(
        service.confirmPhone(guest.id, "unknown-challenge", "123456"),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects an incorrect phone verification code", async () => {
      const correctHash = await hashPassword("unused");
      expect(correctHash).toBe("test-password-hash");

      prisma.authToken.findFirst.mockResolvedValue({
        id: "challenge-id",
        userId: guest.id,
        target: "+919876543210",
        tokenHash: "0".repeat(64),
        attempts: 0,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.confirmPhone(guest.id, "challenge-id", "123456")).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.authToken.updateMany).toHaveBeenCalledWith({
        where: {
          id: "challenge-id",
          consumedAt: null,
          attempts: 0,
        },
        data: { attempts: { increment: 1 } },
      });
    });

    it("rejects a phone challenge that has reached the attempt limit", async () => {
      prisma.authToken.findFirst.mockResolvedValue({
        id: "challenge-id",
        userId: guest.id,
        target: "+919876543210",
        tokenHash: "0".repeat(64),
        attempts: 5,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.confirmPhone(guest.id, "challenge-id", "123456")).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
