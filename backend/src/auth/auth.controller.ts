import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthenticationGuard } from "./authentication.guard.js";
import { AuthService } from "./auth.service.js";
import {
  loginSchema,
  phoneConfirmSchema,
  phoneRequestSchema,
  recoveryCompleteSchema,
  registerSchema,
  tokenSchema,
  type LoginInput,
  type RegisterInput,
} from "./auth.schemas.js";
import { AuthSessionService } from "./session.service.js";
import { CurrentActor, type AuthenticatedActor } from "./identity.js";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: AuthSessionService,
  ) {}

  @Get("dev-users")
  async developmentUsers(): Promise<Array<{ id: string; name: string; role: string }>> {
    if (env.NODE_ENV === "production" || !env.DEV_AUTH_ENABLED) throw new NotFoundException();
    const users = await this.auth.findActiveDevelopmentUsers();
    return users.map((user) => ({
      id: user.id,
      name: user.displayName ?? "Local account",
      role: user.role,
    }));
  }

  @Get("csrf")
  csrf(@Req() request: Request): Promise<string> {
    return this.sessions.csrfToken(request);
  }

  @Get("me")
  async me(@Req() request: Request) {
    if (env.NODE_ENV !== "production" && env.DEV_AUTH_ENABLED && request.header("x-dev-user-id")) {
      const user = await this.auth.findAccount(request.header("x-dev-user-id")!);
      return { user: user?.isActive ? this.auth.toIdentity(user) : null };
    }

    const userId = request.session?.userId;
    if (!userId || request.session.authVersion === undefined) return { user: null };
    const user = await this.auth.findAccount(userId);
    if (!user?.isActive || user.authVersion !== request.session.authVersion) {
      return { user: null };
    }
    return { user: this.auth.toIdentity(user) };
  }

  @Post("register")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() request: Request,
  ) {
    const account = await this.auth.register(body);
    await this.sessions.login(request, account.id, account.authVersion);
    const emailVerificationSent = await this.auth
      .requestEmailVerification(account.id)
      .catch(() => false);
    return {
      user: this.auth.toIdentity(account),
      emailVerificationSent,
      emailVerificationRequired: true,
    };
  }

  @Post("login")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput, @Req() request: Request) {
    const account = await this.auth.authenticate(body);
    await this.sessions.login(request, account.id, account.authVersion);
    return { user: this.auth.toIdentity(account) };
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.logout(request, response);
  }

  @Post("email/verification/request")
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async requestEmailVerification(@Req() request: Request) {
    const userId = request.session?.userId;
    if (!userId) throw new UnauthorizedException();
    const sent = await this.auth.requestEmailVerification(userId);
    return { sent };
  }

  @Post("email/verification/confirm")
  async confirmEmail(@Body(new ZodValidationPipe(tokenSchema)) body: { token: string }) {
    await this.auth.confirmEmail(body.token);
    return { verified: true };
  }

  @Post("phone/verification/request")
  @UseGuards(AuthenticationGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  requestPhoneVerification(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(phoneRequestSchema)) body: { phone: string },
  ) {
    return this.auth.requestPhoneVerification(actor.id, body.phone);
  }

  @Post("phone/verification/confirm")
  @UseGuards(AuthenticationGuard)
  async confirmPhone(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(phoneConfirmSchema)) body: { challengeId: string; code: string },
  ) {
    await this.auth.confirmPhone(actor.id, body.challengeId, body.code);
    return { verified: true };
  }

  @Post("recovery/request")
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async requestRecovery(
    @Body(new ZodValidationPipe(loginSchema.pick({ email: true }))) body: { email: string },
  ) {
    await this.auth.requestRecovery(body.email);
    return { message: "If an account matches that email, recovery instructions will be sent." };
  }

  @Post("recovery/complete")
  async completeRecovery(
    @Body(new ZodValidationPipe(recoveryCompleteSchema)) body: { token: string; password: string },
  ) {
    await this.auth.completeRecovery(body.token, body.password);
    return { passwordReset: true };
  }
}
