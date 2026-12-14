import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const { redisClient, createClientMock, randomBytesMock } = vi.hoisted(() => ({
  redisClient: {
    on: vi.fn(),
    connect: vi.fn(),
    quit: vi.fn(),
    isOpen: false,
  },
  createClientMock: vi.fn(),
  randomBytesMock: vi.fn(),
}));

vi.mock("redis", () => ({
  createClient: createClientMock,
}));

vi.mock("node:crypto", () => ({
  randomBytes: randomBytesMock,
}));

vi.mock("connect-redis", () => ({
  RedisStore: class {
    on = vi.fn();

    constructor(public options: unknown) {}
  },
}));

import { AuthSessionService } from "./session.service.js";

function createRequest() {
  const sessionData: Record<string, unknown> = {};

  const session = Object.assign(sessionData, {
    regenerate: vi.fn((callback: (error?: Error) => void) => callback()),
    save: vi.fn((callback: (error?: Error) => void) => callback()),
    destroy: vi.fn((callback: (error?: Error) => void) => callback()),
  });

  return {
    session,
  } as unknown as Request & {
    session: typeof session;
  };
}

function createResponse() {
  return {
    clearCookie: vi.fn(),
  } as unknown as Response & {
    clearCookie: ReturnType<typeof vi.fn>;
  };
}

describe("AuthSessionService", () => {
  let service: AuthSessionService;

  beforeEach(() => {
    vi.clearAllMocks();

    redisClient.connect.mockResolvedValue(undefined);
    redisClient.quit.mockResolvedValue(undefined);
    createClientMock.mockReturnValue(redisClient);
    randomBytesMock.mockReturnValue({
      toString: vi.fn().mockReturnValue("test-csrf-token"),
    });

    service = new AuthSessionService();
  });

  it("initializes the Redis session store", async () => {
    await service.initialize();

    expect(redisClient.connect).toHaveBeenCalledOnce();
    expect(() => service.middleware).not.toThrow();
  });

  it("does not initialize the store more than once", async () => {
    await service.initialize();
    await service.initialize();

    expect(redisClient.connect).toHaveBeenCalledOnce();
  });

  it("regenerates the session and saves authenticated user details", async () => {
    const request = createRequest();

    await service.login(request, "user-123", 4);

    expect(request.session.regenerate).toHaveBeenCalledOnce();
    expect(request.session.userId).toBe("user-123");
    expect(request.session.authVersion).toBe(4);
    expect(request.session.csrfToken).toBe("test-csrf-token");
    expect(request.session.save).toHaveBeenCalledOnce();
  });

  it("rejects login when session regeneration fails", async () => {
    const request = createRequest();
    request.session.regenerate.mockImplementation((callback) =>
      callback(new Error("regeneration failed")),
    );

    await expect(service.login(request, "user-123", 1)).rejects.toThrow("regeneration failed");

    expect(request.session.save).not.toHaveBeenCalled();
  });

  it("rejects login when session saving fails", async () => {
    const request = createRequest();
    request.session.save.mockImplementation((callback) => callback(new Error("save failed")));

    await expect(service.login(request, "user-123", 1)).rejects.toThrow("save failed");
  });

  it("returns an existing CSRF token without saving again", async () => {
    const request = createRequest();
    request.session.csrfToken = "existing-token";

    await expect(service.csrfToken(request)).resolves.toBe("existing-token");

    expect(request.session.save).not.toHaveBeenCalled();
    expect(randomBytesMock).not.toHaveBeenCalled();
  });

  it("creates and saves a missing CSRF token", async () => {
    const request = createRequest();

    await expect(service.csrfToken(request)).resolves.toBe("test-csrf-token");

    expect(request.session.save).toHaveBeenCalledOnce();
  });

  it("rejects CSRF token creation when saving fails", async () => {
    const request = createRequest();
    request.session.save.mockImplementation((callback) => callback(new Error("save failed")));

    await expect(service.csrfToken(request)).rejects.toThrow("save failed");
  });

  it("destroys the session and clears the cookie on logout", async () => {
    const request = createRequest();
    const response = createResponse();

    await service.logout(request, response);

    expect(request.session.destroy).toHaveBeenCalledOnce();
    expect(response.clearCookie).toHaveBeenCalledOnce();

    expect(response.clearCookie).toHaveBeenCalledWith(
      "adivka.sid",
      expect.objectContaining({
        httpOnly: true,
        path: "/",
      }),
    );
  });

  it("rejects logout when session destruction fails", async () => {
    const request = createRequest();
    const response = createResponse();

    request.session.destroy.mockImplementation((callback) => callback(new Error("destroy failed")));

    await expect(service.logout(request, response)).rejects.toThrow("destroy failed");

    expect(response.clearCookie).not.toHaveBeenCalled();
  });

  it("rejects middleware access before initialization", () => {
    expect(() => service.middleware).toThrow("The session store has not been initialized.");
  });
});
