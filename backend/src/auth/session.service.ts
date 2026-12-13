import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { Request, RequestHandler, Response } from "express";
import { RedisStore } from "connect-redis";
import { createClient } from "redis";
import session, { MemoryStore, type Store } from "express-session";
import { randomBytes } from "node:crypto";
import { env } from "../config/env.js";

const COOKIE_NAME = "adivka.sid";

@Injectable()
export class AuthSessionService implements OnModuleInit, OnModuleDestroy {
  private readonly redis = createClient({
    url: env.REDIS_URL,
    socket: { connectTimeout: 2_000, reconnectStrategy: false },
  });
  private store: Store | undefined;
  private initialized = false;

  async onModuleInit(): Promise<void> {
    await this.initialize();
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.redis.on("error", (error: Error) => {
      console.error("Session Redis connection error:", error.name);
    });

    try {
      await this.redis.connect();
      this.store = new RedisStore({ client: this.redis, prefix: "adivka:session:" });
    } catch {
      if (env.NODE_ENV === "production") {
        throw new Error("Redis must be available to start production session handling.");
      }
      this.store = new MemoryStore();
      console.warn("Redis is unavailable; development sessions will use process memory.");
    }
    this.initialized = true;
  }

  get middleware(): RequestHandler {
    if (!this.store) throw new Error("The session store has not been initialized.");
    return session({
      store: this.store,
      name: COOKIE_NAME,
      secret: env.AUTH_SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        secure: env.NODE_ENV === "production",
        sameSite: env.AUTH_COOKIE_SAME_SITE,
        path: "/",
        maxAge: env.AUTH_SESSION_HOURS * 60 * 60 * 1_000,
      },
    });
  }

  async login(request: Request, userId: string, authVersion: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      request.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    request.session.userId = userId;
    request.session.authVersion = authVersion;
    request.session.csrfToken = randomBytes(32).toString("base64url");
    await this.save(request);
  }

  async csrfToken(request: Request): Promise<string> {
    if (!request.session.csrfToken) {
      request.session.csrfToken = randomBytes(32).toString("base64url");
      await this.save(request);
    }
    return request.session.csrfToken;
  }

  async logout(request: Request, response: Response): Promise<void> {
    if (request.session) {
      await new Promise<void>((resolve, reject) => {
        request.session.destroy((error) => (error ? reject(error) : resolve()));
      });
    }
    response.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: env.AUTH_COOKIE_SAME_SITE,
      path: "/",
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis.isOpen) await this.redis.quit().catch(() => undefined);
  }

  private async save(request: Request): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      request.session.save((error) => (error ? reject(error) : resolve()));
    });
  }
}
