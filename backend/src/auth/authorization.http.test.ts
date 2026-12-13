import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { AuthenticationGuard } from "./authentication.guard.js";
import { RolesGuard } from "./roles.guard.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { NotificationsController } from "../notifications/notifications.controller.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { AdminOwnersController, OwnersController } from "../owners/owners.controller.js";
import { OwnersService } from "../owners/owners.service.js";

const accounts = {
  guest: { id: "guest-user", role: "GUEST", isActive: true, ownerProfile: null },
  owner: {
    id: "owner-user",
    role: "OWNER",
    isActive: true,
    ownerProfile: { id: "owner-profile" },
  },
  admin: { id: "admin-user", role: "ADMIN", isActive: true, ownerProfile: null },
};

describe("HTTP authorization", () => {
  let app: INestApplication;
  const findUser = vi.fn();
  const notificationFindMany = vi.fn();
  const notificationUpdateMany = vi.fn();
  const notificationFindFirst = vi.fn();
  const owners = {
    getMine: vi.fn(),
    pending: vi.fn(),
    apply: vi.fn(),
    updateMine: vi.fn(),
    review: vi.fn(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [NotificationsController, OwnersController, AdminOwnersController],
      providers: [
        AuthenticationGuard,
        RolesGuard,
        NotificationsService,
        { provide: OwnersService, useValue: owners },
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique: findUser },
            notification: {
              findMany: notificationFindMany,
              updateMany: notificationUpdateMany,
              findFirst: notificationFindFirst,
            },
          },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    findUser.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Object.values(accounts).find((account) => account.id === where.id) ?? null,
    );
    notificationFindMany.mockResolvedValue([]);
    notificationUpdateMany.mockResolvedValue({ count: 0 });
    notificationFindFirst.mockResolvedValue(null);
  });

  afterAll(async () => {
    await app.close();
  });

  it("rejects requests without an authenticated identity", async () => {
    await request(app.getHttpServer()).get("/api/v1/notifications/mine").expect(401);
    expect(notificationFindMany).not.toHaveBeenCalled();
  });

  it("rejects an unknown development identity", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/notifications/mine")
      .set("x-dev-user-id", "unknown-user")
      .expect(401);
    expect(notificationFindMany).not.toHaveBeenCalled();
  });

  it("scopes authenticated notification listing to that identity", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/notifications/mine")
      .set("x-dev-user-id", accounts.guest.id)
      .expect(200);

    expect(notificationFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { recipientId: accounts.guest.id } }),
    );
  });

  it("blocks guest access to owner-only profile routes", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/owners/me")
      .set("x-dev-user-id", accounts.guest.id)
      .expect(403);
    expect(owners.getMine).not.toHaveBeenCalled();
  });

  it("blocks owner access to admin-only routes", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/admin/owners/pending")
      .set("x-dev-user-id", accounts.owner.id)
      .expect(403);
    expect(owners.pending).not.toHaveBeenCalled();
  });

  it("allows an admin to access admin-only routes", async () => {
    owners.pending.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get("/api/v1/admin/owners/pending")
      .set("x-dev-user-id", accounts.admin.id)
      .expect(200, []);

    expect(owners.pending).toHaveBeenCalledOnce();
  });

  it("does not reveal another account's notification through the HTTP API", async () => {
    await request(app.getHttpServer())
      .patch("/api/v1/notifications/11111111-1111-4111-8111-111111111111/read")
      .set("x-dev-user-id", accounts.guest.id)
      .expect(404);

    expect(notificationUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "11111111-1111-4111-8111-111111111111",
          recipientId: accounts.guest.id,
          readAt: null,
        },
      }),
    );
  });

  it("allows an owner to access their own profile handler", async () => {
    owners.getMine.mockResolvedValue({ id: accounts.owner.ownerProfile.id });

    await request(app.getHttpServer())
      .get("/api/v1/owners/me")
      .set("x-dev-user-id", accounts.owner.id)
      .expect(200, { id: accounts.owner.ownerProfile.id });

    expect(owners.getMine).toHaveBeenCalledWith({
      id: accounts.owner.id,
      role: "OWNER",
      ownerProfileId: accounts.owner.ownerProfile.id,
    });
  });
});
