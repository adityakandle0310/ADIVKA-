import { Controller, Get, HttpCode, HttpStatus, OnModuleDestroy, Res } from "@nestjs/common";
import type { Response } from "express";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { PrismaService } from "../prisma/prisma.service.js";

@Controller("health")
export class HealthController implements OnModuleDestroy {
  private readonly redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 1_000,
    retryStrategy: () => null,
  });

  constructor(private readonly prisma: PrismaService) {}

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }

  @Get("live")
  @HttpCode(HttpStatus.OK)
  live(): { status: string } {
    return { status: "ok" };
  }

  @Get("ready")
  async ready(@Res({ passthrough: true }) response: Response): Promise<Record<string, unknown>> {
    const checks: Record<string, boolean> = { database: false, redis: false };

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = true;
    } catch {
      checks.database = false;
    }

    try {
      if (this.redis.status === "wait") await this.redis.connect();
      checks.redis = (await this.redis.ping()) === "PONG";
    } catch {
      checks.redis = false;
    }

    const ready = Object.values(checks).every(Boolean);
    response.status(ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ready ? "ready" : "degraded", checks };
  }
}
