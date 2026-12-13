import { createHash } from "node:crypto";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";
import type { CommissionBasis } from "../generated/prisma/client.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { CreateCommissionRuleInput } from "./commission.schemas.js";

type CommissionRuleView = {
  id: string;
  name: string;
  version: number;
  rateBasisPoints: number;
  basis: CommissionBasis;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
};

const ruleViewSelect = {
  id: true,
  name: true,
  version: true,
  rateBasisPoints: true,
  basis: true,
  effectiveFrom: true,
  effectiveTo: true,
  isActive: true,
} as const;

@Injectable()
export class CommissionsService {
  constructor(private readonly prisma: PrismaService) {}

  listRules() {
    return this.prisma.commissionRule.findMany({
      orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
      select: { ...ruleViewSelect, _count: { select: { snapshots: true } } },
      take: 100,
    });
  }

  async createRule(
    actor: AuthenticatedActor,
    input: CreateCommissionRuleInput,
    idempotencyKey: string,
  ): Promise<CommissionRuleView> {
    const { reason, ...ruleInput } = input;
    const idempotencyHash = createHash("sha256")
      .update(JSON.stringify({ ...ruleInput, reason }))
      .digest("hex");
    const existing = await this.prisma.commissionRule.findUnique({
      where: { idempotencyKey },
      select: { ...ruleViewSelect, idempotencyHash: true },
    });
    if (existing) return this.replayOrConflict(existing.idempotencyHash, idempotencyHash, existing);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const replay = await tx.commissionRule.findUnique({
              where: { idempotencyKey },
              select: { ...ruleViewSelect, idempotencyHash: true },
            });
            if (replay)
              return this.replayOrConflict(replay.idempotencyHash, idempotencyHash, replay);

            const startsAt = new Date(ruleInput.effectiveFrom);
            const endsAt = ruleInput.effectiveTo ? new Date(ruleInput.effectiveTo) : null;
            const activeRules = await tx.commissionRule.findMany({
              where: {
                isActive: true,
                effectiveFrom: { lt: endsAt ?? new Date("9999-12-31T23:59:59.999Z") },
                OR: [{ effectiveTo: null }, { effectiveTo: { gt: startsAt } }],
              },
              orderBy: { effectiveFrom: "asc" },
            });

            for (const previous of activeRules) {
              if (previous.effectiveFrom >= startsAt) {
                throw new ConflictException(
                  "This commission interval overlaps a later active rule. Deactivate or reschedule that rule first.",
                );
              }
              if (previous.effectiveTo && previous.effectiveTo <= startsAt) continue;
              await tx.commissionRule.update({
                where: { id: previous.id },
                data: { effectiveTo: startsAt },
              });
              await tx.auditLog.create({
                data: {
                  actorId: actor.id,
                  action: "commission_rule.superseded",
                  resource: "commission_rule",
                  resourceId: previous.id,
                  metadata: {
                    previous: {
                      effectiveTo: previous.effectiveTo?.toISOString() ?? null,
                      isActive: previous.isActive,
                    },
                    next: { effectiveTo: startsAt.toISOString(), isActive: previous.isActive },
                    reason,
                  },
                },
              });
            }

            const latestVersion = await tx.commissionRule.findFirst({
              where: { name: ruleInput.name },
              orderBy: { version: "desc" },
              select: { version: true },
            });
            const created = await tx.commissionRule.create({
              data: {
                ...ruleInput,
                effectiveFrom: startsAt,
                effectiveTo: endsAt,
                version: (latestVersion?.version ?? 0) + 1,
                isActive: true,
                idempotencyKey,
                idempotencyHash,
              },
              select: ruleViewSelect,
            });
            await tx.auditLog.create({
              data: {
                actorId: actor.id,
                action: "commission_rule.created",
                resource: "commission_rule",
                resourceId: created.id,
                metadata: {
                  previous: latestVersion
                    ? { name: ruleInput.name, version: latestVersion.version }
                    : null,
                  next: {
                    name: created.name,
                    version: created.version,
                    rateBasisPoints: created.rateBasisPoints,
                    basis: created.basis,
                    effectiveFrom: created.effectiveFrom.toISOString(),
                    effectiveTo: created.effectiveTo?.toISOString() ?? null,
                    isActive: created.isActive,
                  },
                  reason,
                },
              },
            });
            return created;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await this.prisma.commissionRule.findUnique({
            where: { idempotencyKey },
            select: { ...ruleViewSelect, idempotencyHash: true },
          });
          if (raced) return this.replayOrConflict(raced.idempotencyHash, idempotencyHash, raced);
          throw new ConflictException(
            "Another commission rule change was committed concurrently. Refresh the list and retry.",
          );
        }
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2034" &&
          attempt < 2
        )
          continue;
        throw error;
      }
    }
    throw new ConflictException(
      "The commission rule could not be saved after concurrent updates. Retry the request.",
    );
  }

  async deactivateRule(
    actor: AuthenticatedActor,
    id: string,
    reason: string,
  ): Promise<CommissionRuleView> {
    return this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.commissionRule.findUnique({
          where: { id },
          select: ruleViewSelect,
        });
        if (!existing) throw new NotFoundException("Commission rule not found.");
        if (!existing.isActive) return existing;
        const updated = await tx.commissionRule.update({
          where: { id },
          data: { isActive: false },
          select: ruleViewSelect,
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "commission_rule.deactivated",
            resource: "commission_rule",
            resourceId: id,
            metadata: {
              previous: {
                isActive: existing.isActive,
                effectiveTo: existing.effectiveTo?.toISOString() ?? null,
              },
              next: {
                isActive: updated.isActive,
                effectiveTo: updated.effectiveTo?.toISOString() ?? null,
              },
              reason,
            },
          },
        });
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private replayOrConflict(
    existingHash: string | null,
    expectedHash: string,
    existing: CommissionRuleView & { idempotencyHash: string | null },
  ): CommissionRuleView {
    if (existingHash !== expectedHash)
      throw new ConflictException(
        "The idempotency key was already used for a different commission rule.",
      );
    return {
      id: existing.id,
      name: existing.name,
      version: existing.version,
      rateBasisPoints: existing.rateBasisPoints,
      basis: existing.basis,
      effectiveFrom: existing.effectiveFrom,
      effectiveTo: existing.effectiveTo,
      isActive: existing.isActive,
    };
  }
}
