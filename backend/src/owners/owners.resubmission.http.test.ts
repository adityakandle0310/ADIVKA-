import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticationGuard } from "../auth/authentication.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AdminOwnersController, OwnersController } from "./owners.controller.js";
import { OwnersService } from "./owners.service.js";

const accounts = {
  owner: {
    id: "owner-user",
    role: "OWNER",
    isActive: true,
    ownerProfile: { id: "profile-1" },
  },
  guest: { id: "guest-user", role: "GUEST", isActive: true, ownerProfile: null },
};

describe("Owner resubmission HTTP authorization", () => {
  let app: INestApplication;
  const findUser = vi.fn();
  const resubmit = vi.fn();
  const apply = vi.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OwnersController, AdminOwnersController],
      providers: [
        AuthenticationGuard,
        RolesGuard,
        { provide: OwnersService, useValue: { resubmit, apply } },
        { provide: PrismaService, useValue: { user: { findUnique: findUser } } },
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
    resubmit.mockResolvedValue({
      id: "profile-1",
      businessName: "Revised stays",
      verificationStatus: "PENDING",
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("requires an authenticated owner to resubmit an application", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/owners/me/resubmit")
      .send({ businessName: "Revised stays" })
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/owners/me/resubmit")
      .set("x-dev-user-id", accounts.guest.id)
      .send({ businessName: "Revised stays" })
      .expect(403);

    expect(resubmit).not.toHaveBeenCalled();
  });

  it("passes the authenticated owner and validated name to the resubmission service", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/owners/me/resubmit")
      .set("x-dev-user-id", accounts.owner.id)
      .send({ businessName: "  Revised stays  " })
      .expect(201, {
        id: "profile-1",
        businessName: "Revised stays",
        verificationStatus: "PENDING",
      });

    expect(resubmit).toHaveBeenCalledWith(
      { id: accounts.owner.id, role: "OWNER", ownerProfileId: "profile-1" },
      "Revised stays",
    );
  });

  it("does not allow an existing owner to start a second application", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/owners/apply")
      .set("x-dev-user-id", accounts.owner.id)
      .send({ businessName: "Second business" })
      .expect(403);

    expect(apply).not.toHaveBeenCalled();
  });

  it("validates the revised business name", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/owners/me/resubmit")
      .set("x-dev-user-id", accounts.owner.id)
      .send({ businessName: "x" })
      .expect(400);

    expect(resubmit).not.toHaveBeenCalled();
  });
});
