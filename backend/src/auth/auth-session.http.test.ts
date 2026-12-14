import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";

import { AuthController } from "./auth.controller.js";
import { AuthenticationGuard } from "./authentication.guard.js";
import { AuthService } from "./auth.service.js";
import { AuthSessionService } from "./session.service.js";
import { PrismaService } from "../prisma/prisma.service.js";

vi.mock("../config/env.js", () => ({
  env: {
    NODE_ENV: "test",
    DEV_AUTH_ENABLED: false,
    AUTH_SESSION_SECRET: "test-session-secret-that-is-long-enough",
    AUTH_SESSION_HOURS: 12,
    AUTH_COOKIE_SAME_SITE: "lax",
    WEB_ORIGIN: "http://127.0.0.1:3000",
    REDIS_URL: "redis://127.0.0.1:6379",
  },
}));
vi.mock("redis", () => ({
  createClient: () => ({
    on: vi.fn(),
    connect: vi.fn().mockRejectedValue(new Error("Redis disabled in test")),
    quit: vi.fn().mockResolvedValue(undefined),
    isOpen: false,
  }),
}));

const account = {
  id: "guest-session-user",
  email: "guest@example.com",
  phone: null,
  displayName: "Session Guest",
  role: "GUEST",
  emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
  phoneVerifiedAt: null,
  authVersion: 1,
  isActive: true,
  passwordHash: "stored-password-hash",
};

describe("HTTP session authentication", () => {
  let app: INestApplication;
  const findUnique = vi.fn();
  const authenticate = vi.fn();
  const findAccount = vi.fn();
  const toIdentity = vi.fn();

  const register = vi.fn();
  const requestEmailVerification = vi.fn();
  const confirmEmail = vi.fn();
  const requestPhoneVerification = vi.fn();
  const confirmPhone = vi.fn();
  const requestRecovery = vi.fn();
  const completeRecovery = vi.fn();

  const auth = {
    authenticate,
    findAccount,
    toIdentity,
    register,
    requestEmailVerification,
    confirmEmail,
    requestPhoneVerification,
    confirmPhone,
    requestRecovery,
    completeRecovery,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthenticationGuard,
        AuthSessionService,
        { provide: AuthService, useValue: auth },
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique },
          },
        },
      ],
    }).compile();

    app = module.createNestApplication();

    const sessions = app.get(AuthSessionService);
    await sessions.initialize();

    app.use(sessions.middleware);
    app.setGlobalPrefix("api/v1");

    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();

    authenticate.mockResolvedValue(account);
    register.mockResolvedValue(account);
    requestEmailVerification.mockResolvedValue(true);
    confirmEmail.mockResolvedValue(undefined);
    requestPhoneVerification.mockResolvedValue({
      challengeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    confirmPhone.mockResolvedValue(undefined);
    requestRecovery.mockResolvedValue(undefined);
    completeRecovery.mockResolvedValue(undefined);
    findAccount.mockResolvedValue(account);
    toIdentity.mockImplementation((user) => ({
      id: user.id,
      email: user.email,
      phone: user.phone,
      displayName: user.displayName,
      role: user.role,
      emailVerifiedAt: user.emailVerifiedAt,
      phoneVerifiedAt: user.phoneVerifiedAt,
    }));

    findUnique.mockImplementation(async ({ where }) => {
      return where.id === account.id ? account : null;
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("creates a session cookie after successful login", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: account.email,
        password: "correct-password",
      })
      .expect(201);

    expect(response.headers["set-cookie"]).toBeDefined();
    expect(String(response.headers["set-cookie"])).toContain("adivka.sid=");
    expect(authenticate).toHaveBeenCalledWith({
      email: account.email,
      password: "correct-password",
    });
  });

  it("uses the session cookie to retrieve the authenticated account", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: account.email,
        password: "correct-password",
      })
      .expect(201);

    const cookie = login.headers["set-cookie"];

    const response = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookie)
      .expect(200);

    expect(response.body.user).toMatchObject({
      id: account.id,
      email: account.email,
      role: account.role,
    });

    expect(findAccount).toHaveBeenCalledWith(account.id);
  });

  it("rejects protected requests without a session cookie", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .send({ phone: "+919876543210" })
      .expect(401);
  });

  it("rejects development identity headers when the bypass is disabled", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .set("x-dev-user-id", account.id)
      .send({ phone: "+919876543210" })
      .expect(401);

    expect(findUnique).not.toHaveBeenCalled();
  });

  it("rejects a session when the database authVersion has changed", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: account.email,
        password: "correct-password",
      })
      .expect(201);

    findUnique.mockResolvedValue({
      ...account,
      authVersion: account.authVersion + 1,
    });

    await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .set("Cookie", login.headers["set-cookie"])
      .send({ phone: "+919876543210" })
      .expect(401);
  });

  it("rejects sessions belonging to inactive accounts", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: account.email,
        password: "correct-password",
      })
      .expect(201);

    findUnique.mockResolvedValue({
      ...account,
      isActive: false,
    });

    await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .set("Cookie", login.headers["set-cookie"])
      .send({ phone: "+919876543210" })
      .expect(401);
  });

  it("forbids unverified accounts from protected routes", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: account.email,
        password: "correct-password",
      })
      .expect(201);

    findUnique.mockResolvedValue({
      ...account,
      emailVerifiedAt: null,
    });

    await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .set("Cookie", login.headers["set-cookie"])
      .send({ phone: "+919876543210" })
      .expect(403);
  });

  it("destroys the authenticated session on logout", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: account.email,
        password: "correct-password",
      })
      .expect(201);

    const cookie = login.headers["set-cookie"];

    await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Cookie", cookie)
      .expect(204);

    await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .set("Cookie", cookie)
      .send({ phone: "+919876543210" })
      .expect(401);
  });
  it("registers a guest account and creates a session", async () => {
    const input = {
      email: "newguest@example.com",
      password: "StrongPassword123!",
      displayName: "New Guest",
    };

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send(input)
      .expect(201);

    expect(response.body).toMatchObject({
      user: { id: account.id, role: "GUEST" },
      emailVerificationSent: true,
      emailVerificationRequired: true,
    });

    expect(response.headers["set-cookie"]).toBeDefined();
    expect(register).toHaveBeenCalledWith(input);
    expect(requestEmailVerification).toHaveBeenCalledWith(account.id);
  });

  it("rejects registration with an invalid password", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "newguest@example.com",
        password: "short",
        displayName: "New Guest",
      })
      .expect(400);

    expect(register).not.toHaveBeenCalled();
  });

  it("requests email verification for the authenticated account", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: account.email, password: "correct-password" })
      .expect(201);

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/email/verification/request")
      .set("Cookie", login.headers["set-cookie"])
      .expect(201);

    expect(response.body).toEqual({ sent: true });
    expect(requestEmailVerification).toHaveBeenCalledWith(account.id);
  });

  it("confirms email verification using a valid token", async () => {
    const token = "valid-email-verification-token-123";

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/email/verification/confirm")
      .send({ token })
      .expect(201);

    expect(response.body).toEqual({ verified: true });
    expect(confirmEmail).toHaveBeenCalledWith(token);
  });

  it("rejects an invalid email verification token payload", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/email/verification/confirm")
      .send({ token: "short" })
      .expect(400);

    expect(confirmEmail).not.toHaveBeenCalled();
  });

  it("requests phone verification for an authenticated account", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: account.email, password: "correct-password" })
      .expect(201);

    const phone = "+919876543210";

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/request")
      .set("Cookie", login.headers["set-cookie"])
      .send({ phone })
      .expect(201);

    expect(response.body).toEqual({
      challengeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    expect(requestPhoneVerification).toHaveBeenCalledWith(account.id, phone);
  });

  it("confirms phone verification for an authenticated account", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: account.email, password: "correct-password" })
      .expect(201);

    const challengeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const code = "123456";

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/phone/verification/confirm")
      .set("Cookie", login.headers["set-cookie"])
      .send({ challengeId, code })
      .expect(201);

    expect(response.body).toEqual({ verified: true });
    expect(confirmPhone).toHaveBeenCalledWith(account.id, challengeId, code);
  });

  it("returns a generic response for account recovery requests", async () => {
    const email = "guest@example.com";

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/recovery/request")
      .send({ email })
      .expect(202);

    expect(response.body).toEqual({
      message: "If an account matches that email, recovery instructions will be sent.",
    });
    expect(requestRecovery).toHaveBeenCalledWith(email);
  });

  it("completes password recovery using a valid token", async () => {
    const token = "valid-password-recovery-token-123";
    const password = "NewStrongPassword123!";

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/recovery/complete")
      .send({ token, password })
      .expect(201);

    expect(response.body).toEqual({ passwordReset: true });
    expect(completeRecovery).toHaveBeenCalledWith(token, password);
  });
});
