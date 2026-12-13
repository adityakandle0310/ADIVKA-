import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { AuthTokenPurpose, UserRole } from "../generated/prisma/client.js";
import { env } from "../config/env.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { EmailDeliveryService } from "./email-delivery.service.js";
import { hashPassword, verifyPassword } from "./password-hashing.js";
import { SmsDeliveryService } from "./sms-delivery.service.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";

export interface AuthIdentity {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string | null;
  role: UserRole;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
}

export interface AuthAccount extends AuthIdentity {
  authVersion: number;
  isActive: boolean;
}

const TOKEN_LIFETIME_MINUTES = 30;
const PHONE_CODE_LIFETIME_MINUTES = 5;
const MAX_REQUESTS_PER_HOUR = 3;
const MAX_PHONE_ATTEMPTS = 5;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function sameHash(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function accountFields<T extends AuthAccount>(user: T): AuthIdentity {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    displayName: user.displayName,
    role: user.role,
    emailVerifiedAt: user.emailVerifiedAt,
    phoneVerifiedAt: user.phoneVerifiedAt,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailDeliveryService,
    private readonly sms: SmsDeliveryService,
  ) {}

  async register(input: RegisterInput): Promise<AuthAccount> {
    const passwordHash = await hashPassword(input.password);
    try {
      return await this.prisma.user.create({
        data: {
          email: normalizeEmail(input.email),
          phone: input.phone ?? null,
          displayName: input.displayName,
          passwordHash,
          role: UserRole.GUEST,
        },
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ConflictException("An account already exists for this email or phone.");
      }
      throw error;
    }
  }

  async authenticate(input: LoginInput): Promise<AuthAccount> {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(input.email) },
    });

    if (!user?.passwordHash || !user.isActive) {
      await hashPassword(input.password);
      throw new UnauthorizedException("Email or password is incorrect.");
    }

    if (!(await verifyPassword(input.password, user.passwordHash))) {
      throw new UnauthorizedException("Email or password is incorrect.");
    }

    return user;
  }

  async findAccount(userId: string): Promise<AuthAccount | null> {
    return this.prisma.user.findUnique({ where: { id: userId } });
  }

  findActiveDevelopmentUsers() {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, displayName: true, role: true },
      orderBy: { role: "asc" },
      take: 10,
    });
  }

  toIdentity(account: AuthAccount): AuthIdentity {
    return accountFields(account);
  }

  async requestEmailVerification(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.email || user.emailVerifiedAt) return Boolean(user?.emailVerifiedAt);
    if (!this.email.isConfigured) return false;

    await this.enforceRequestLimit(userId, AuthTokenPurpose.EMAIL_VERIFICATION);
    const token = await this.createToken(
      userId,
      AuthTokenPurpose.EMAIL_VERIFICATION,
      user.email,
      TOKEN_LIFETIME_MINUTES,
    );
    const link = new URL("/verify-email", env.WEB_ORIGIN);
    link.searchParams.set("token", token);

    try {
      await this.email.send(
        user.email,
        "Verify your ADIVKA account",
        `Verify your email address within ${TOKEN_LIFETIME_MINUTES} minutes: ${link.toString()}`,
      );
    } catch {
      await this.consumeToken(hashToken(token));
      return false;
    }
    return true;
  }

  async confirmEmail(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    const now = new Date();
    const record = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    if (
      !record ||
      record.purpose !== AuthTokenPurpose.EMAIL_VERIFICATION ||
      record.consumedAt ||
      record.expiresAt <= now
    ) {
      throw new BadRequestException("The verification link is invalid or expired.");
    }

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({
        where: {
          id: record.id,
          purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException("The verification link is invalid or expired.");
      }
      const verified = await tx.user.updateMany({
        where: { id: record.userId, email: record.target, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      if (verified.count !== 1) {
        throw new BadRequestException("The verification link is invalid or expired.");
      }
    });
  }

  async requestPhoneVerification(userId: string, phone: string): Promise<{ challengeId: string }> {
    if (!this.sms.isConfigured)
      throw new ServiceUnavailableException("No SMS provider is configured.");

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.emailVerifiedAt) {
      throw new UnauthorizedException("Verify your email address before verifying a phone number.");
    }

    const normalizedPhone = phone.trim();
    const existingPhone = await this.prisma.user.findUnique({ where: { phone: normalizedPhone } });
    if (existingPhone && existingPhone.id !== userId) {
      throw new ConflictException("This phone number is already associated with another account.");
    }
    await this.enforceRequestLimit(userId, AuthTokenPurpose.PHONE_VERIFICATION);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pendingPhone: normalizedPhone },
    });

    const code = String(randomInt(100_000, 1_000_000));
    const challenge = await this.createTokenRecord(
      userId,
      AuthTokenPurpose.PHONE_VERIFICATION,
      normalizedPhone,
      hashToken(code),
      PHONE_CODE_LIFETIME_MINUTES,
    );
    try {
      await this.sms.send(
        normalizedPhone,
        `Your ADIVKA verification code is ${code}. It expires in ${PHONE_CODE_LIFETIME_MINUTES} minutes.`,
      );
    } catch {
      await this.prisma.authToken.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await this.prisma.user.updateMany({
        where: { id: userId, pendingPhone: normalizedPhone },
        data: { pendingPhone: null },
      });
      throw new ServiceUnavailableException("SMS delivery is unavailable.");
    }

    return { challengeId: challenge.id };
  }

  async confirmPhone(userId: string, challengeId: string, code: string): Promise<void> {
    const now = new Date();
    const challenge = await this.prisma.authToken.findFirst({
      where: {
        id: challengeId,
        userId,
        purpose: AuthTokenPurpose.PHONE_VERIFICATION,
        consumedAt: null,
        expiresAt: { gt: now },
      },
    });
    if (!challenge || challenge.attempts >= MAX_PHONE_ATTEMPTS) {
      throw new BadRequestException("The verification code is invalid or expired.");
    }

    if (!sameHash(challenge.tokenHash, hashToken(code))) {
      await this.prisma.authToken.updateMany({
        where: { id: challenge.id, consumedAt: null, attempts: challenge.attempts },
        data: {
          attempts: { increment: 1 },
          ...(challenge.attempts + 1 >= MAX_PHONE_ATTEMPTS ? { consumedAt: now } : {}),
        },
      });
      throw new BadRequestException("The verification code is invalid or expired.");
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const consumed = await tx.authToken.updateMany({
          where: {
            id: challenge.id,
            userId,
            purpose: AuthTokenPurpose.PHONE_VERIFICATION,
            consumedAt: null,
            attempts: { lt: MAX_PHONE_ATTEMPTS },
            expiresAt: { gt: now },
          },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) {
          throw new BadRequestException("The verification code is invalid or expired.");
        }
        const verified = await tx.user.updateMany({
          where: {
            id: userId,
            emailVerifiedAt: { not: null },
            pendingPhone: challenge.target,
          },
          data: { phone: challenge.target, pendingPhone: null, phoneVerifiedAt: now },
        });
        if (verified.count !== 1) {
          throw new BadRequestException("The verification code is invalid or expired.");
        }
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "This phone number is already associated with another account.",
        );
      }
      throw error;
    }
  }

  async requestRecovery(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
    if (!user || !this.email.isConfigured) return;

    try {
      await this.enforceRequestLimit(user.id, AuthTokenPurpose.PASSWORD_RECOVERY);
      const token = await this.createToken(
        user.id,
        AuthTokenPurpose.PASSWORD_RECOVERY,
        user.email ?? "",
        TOKEN_LIFETIME_MINUTES,
      );
      const link = new URL("/reset-password", env.WEB_ORIGIN);
      link.searchParams.set("token", token);
      await this.email.send(
        user.email!,
        "Reset your ADIVKA password",
        `Reset your password within ${TOKEN_LIFETIME_MINUTES} minutes: ${link.toString()}`,
      );
    } catch {
      // Always return the same result so recovery requests do not disclose account existence.
    }
  }

  async completeRecovery(token: string, password: string): Promise<void> {
    const tokenHash = hashToken(token);
    const record = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    const now = new Date();
    if (
      !record ||
      record.purpose !== AuthTokenPurpose.PASSWORD_RECOVERY ||
      record.consumedAt ||
      record.expiresAt <= now
    ) {
      throw new BadRequestException("The recovery link is invalid or expired.");
    }

    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({
        where: {
          id: record.id,
          purpose: AuthTokenPurpose.PASSWORD_RECOVERY,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException("The recovery link is invalid or expired.");
      }
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
    });
  }

  private async createToken(
    userId: string,
    purpose: AuthTokenPurpose,
    target: string,
    lifetimeMinutes: number,
  ): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.createTokenRecord(userId, purpose, target, hashToken(token), lifetimeMinutes);
    return token;
  }

  private async createTokenRecord(
    userId: string,
    purpose: AuthTokenPurpose,
    target: string,
    tokenHash: string,
    lifetimeMinutes: number,
  ) {
    const now = new Date();
    await this.prisma.authToken.updateMany({
      where: { userId, purpose, consumedAt: null },
      data: { consumedAt: now },
    });
    return this.prisma.authToken.create({
      data: {
        userId,
        purpose,
        target,
        tokenHash,
        expiresAt: new Date(now.getTime() + lifetimeMinutes * 60_000),
      },
    });
  }

  private async enforceRequestLimit(userId: string, purpose: AuthTokenPurpose): Promise<void> {
    const recentCount = await this.prisma.authToken.count({
      where: {
        userId,
        purpose,
        createdAt: { gte: new Date(Date.now() - 60 * 60_000) },
      },
    });
    if (recentCount >= MAX_REQUESTS_PER_HOUR) {
      throw new HttpException(
        "Too many verification requests. Try again later.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async consumeToken(tokenHash: string): Promise<void> {
    await this.prisma.authToken.updateMany({
      where: { tokenHash, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  }
}
