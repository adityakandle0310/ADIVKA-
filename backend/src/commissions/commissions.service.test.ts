import { ConflictException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "../auth/identity.js";
import { CommissionsService } from "./commissions.service.js";
import type { CreateCommissionRuleInput } from "./commission.schemas.js";

const actor = { id: "admin-1", role: "ADMIN", ownerProfileId: null } as AuthenticatedActor;
const input: CreateCommissionRuleInput = {
  name: "MARKETPLACE",
  rateBasisPoints: 1250,
  basis: "ROOM_SUBTOTAL",
  effectiveFrom: "2026-12-12T00:00:00.000Z",
  effectiveTo: null,
  reason: "Approved marketplace rate",
};

function transactionMocks() {
  const tx = {
    commissionRule: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  };
  const prisma = {
    commissionRule: { findUnique: vi.fn() },
    $transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  return { prisma, tx };
}

describe("admin commission rules", () => {
  it("creates a version, closes the overlapping rule, and audits both changes", async () => {
    const { prisma, tx } = transactionMocks();
    const previous = {
      id: "rule-v1",
      name: "MARKETPLACE",
      version: 1,
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      effectiveTo: null,
      isActive: true,
    };
    const created = {
      id: "rule-v2",
      name: input.name,
      version: 2,
      rateBasisPoints: input.rateBasisPoints,
      basis: input.basis,
      effectiveFrom: new Date(input.effectiveFrom),
      effectiveTo: null,
      isActive: true,
    };
    prisma.commissionRule.findUnique.mockResolvedValue(null);
    tx.commissionRule.findUnique.mockResolvedValue(null);
    tx.commissionRule.findMany.mockResolvedValue([previous]);
    tx.commissionRule.findFirst.mockResolvedValue({ version: 1 });
    tx.commissionRule.update.mockResolvedValue({
      ...previous,
      effectiveTo: new Date(input.effectiveFrom),
    });
    tx.commissionRule.create.mockResolvedValue(created);
    const service = new CommissionsService(prisma as never);

    await expect(service.createRule(actor, input, "commission-key-1")).resolves.toEqual(created);

    expect(tx.commissionRule.update).toHaveBeenCalledWith({
      where: { id: previous.id },
      data: { effectiveTo: new Date(input.effectiveFrom) },
    });
    expect(tx.commissionRule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          version: 2,
          rateBasisPoints: 1250,
          idempotencyKey: "commission-key-1",
        }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it("replays the same idempotency key without opening a transaction", async () => {
    const { prisma } = transactionMocks();
    const { createHash } = await import("node:crypto");
    const idempotencyHash = createHash("sha256")
      .update(JSON.stringify({ ...input, reason: input.reason }))
      .digest("hex");
    const existing = {
      id: "rule-v2",
      name: input.name,
      version: 2,
      rateBasisPoints: input.rateBasisPoints,
      basis: input.basis,
      effectiveFrom: new Date(input.effectiveFrom),
      effectiveTo: null,
      isActive: true,
      idempotencyHash,
    };
    prisma.commissionRule.findUnique.mockResolvedValue(existing);
    const service = new CommissionsService(prisma as never);

    await expect(service.createRule(actor, input, "commission-key-1")).resolves.toEqual({
      id: existing.id,
      name: existing.name,
      version: existing.version,
      rateBasisPoints: existing.rateBasisPoints,
      basis: existing.basis,
      effectiveFrom: existing.effectiveFrom,
      effectiveTo: existing.effectiveTo,
      isActive: existing.isActive,
    });
    expect(await service.createRule(actor, input, "commission-key-1")).not.toHaveProperty(
      "idempotencyHash",
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects reuse of an idempotency key for a different payload", async () => {
    const { prisma } = transactionMocks();
    prisma.commissionRule.findUnique.mockResolvedValue({
      id: "rule-v2",
      idempotencyHash: "different-request",
    });
    const service = new CommissionsService(prisma as never);

    await expect(service.createRule(actor, input, "commission-key-1")).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects an interval that would overlap a later active rule", async () => {
    const { prisma, tx } = transactionMocks();
    prisma.commissionRule.findUnique.mockResolvedValue(null);
    tx.commissionRule.findUnique.mockResolvedValue(null);
    tx.commissionRule.findMany.mockResolvedValue([
      {
        id: "future-rule",
        effectiveFrom: new Date("2027-01-01T00:00:00Z"),
        effectiveTo: null,
        isActive: true,
      },
    ]);
    const service = new CommissionsService(prisma as never);

    await expect(service.createRule(actor, input, "commission-key-1")).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.commissionRule.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it("deactivates and audits once, then treats repeated deactivation as an idempotent read", async () => {
    const { prisma, tx } = transactionMocks();
    const active = { id: "rule-v2", isActive: true, effectiveTo: null };
    const inactive = { ...active, isActive: false };
    tx.commissionRule.findUnique.mockResolvedValueOnce(active).mockResolvedValueOnce(inactive);
    tx.commissionRule.update.mockResolvedValue(inactive);
    const service = new CommissionsService(prisma as never);

    await expect(
      service.deactivateRule(actor, active.id, "Rate no longer approved"),
    ).resolves.toEqual(inactive);
    await expect(
      service.deactivateRule(actor, active.id, "Rate no longer approved"),
    ).resolves.toEqual(inactive);
    expect(tx.commissionRule.update).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });
});
