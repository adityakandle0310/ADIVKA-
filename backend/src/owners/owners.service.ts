import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { UserRole } from "../generated/prisma/client.js";
import type { AuthenticatedActor } from "../auth/identity.js";
import { AuditService } from "../common/audit.service.js";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class OwnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async apply(actor: AuthenticatedActor, businessName: string) {
    if (actor.role !== UserRole.GUEST)
      throw new ConflictException("This account already has an owner or administrator role.");
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.ownerProfile.findUnique({ where: { userId: actor.id } });
      if (existing)
        throw new ConflictException("An owner profile already exists for this account.");
      const profile = await tx.ownerProfile.create({
        data: {
          userId: actor.id,
          businessName,
          verificationStatus: "PENDING",
          verificationRecords: { create: { status: "PENDING" } },
        },
      });
      await tx.user.update({ where: { id: actor.id }, data: { role: "OWNER" } });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "owner.application_submitted",
          resource: "owner_profile",
          resourceId: profile.id,
        },
      });
      return profile;
    });
    await this.audit.record({
      actorId: actor.id,
      action: "owner.application_created",
      resource: "owner_profile",
      resourceId: result.id,
    });
    return result;
  }

  async getMine(actor: AuthenticatedActor) {
    const profile = await this.prisma.ownerProfile.findUnique({
      where: { userId: actor.id },
      include: { verificationRecords: { orderBy: { createdAt: "desc" }, take: 10 } },
    });
    if (!profile) throw new NotFoundException("Owner profile not found.");
    return profile;
  }

  async updateMine(actor: AuthenticatedActor, businessName: string) {
    const profile = await this.prisma.ownerProfile.findUnique({ where: { userId: actor.id } });
    if (!profile) throw new NotFoundException("Owner profile not found.");
    if (profile.verificationStatus === "APPROVED" || profile.verificationStatus === "REJECTED") {
      throw new ConflictException(
        "A finalized owner profile cannot be changed here. Contact support to request a review.",
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ownerProfile.update({
        where: { id: profile.id },
        data: { businessName },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "owner.profile_updated",
          resource: "owner_profile",
          resourceId: profile.id,
          metadata: { previousBusinessName: profile.businessName, businessName },
        },
      });
      return updated;
    });
  }

  async resubmit(actor: AuthenticatedActor, businessName: string) {
    if (actor.role !== UserRole.OWNER) {
      throw new ForbiddenException("Only owner accounts can resubmit owner applications.");
    }

    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.ownerProfile.findUnique({ where: { userId: actor.id } });
      if (!profile) throw new NotFoundException("Owner profile not found.");
      if (
        profile.verificationStatus !== "REJECTED" &&
        profile.verificationStatus !== "NEEDS_INFORMATION"
      ) {
        throw new ConflictException(
          "Only rejected or needs-information applications can be resubmitted.",
        );
      }

      const reopened = await tx.ownerProfile.updateMany({
        where: {
          id: profile.id,
          userId: actor.id,
          verificationStatus: { in: ["REJECTED", "NEEDS_INFORMATION"] },
        },
        data: {
          businessName,
          verificationStatus: "PENDING",
          verificationNote: null,
          verifiedAt: null,
        },
      });
      if (reopened.count !== 1) {
        throw new ConflictException(
          "The application changed while it was being resubmitted. Refresh and try again.",
        );
      }

      await tx.ownerVerification.create({
        data: { ownerProfileId: profile.id, status: "PENDING" },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "owner.application_resubmitted",
          resource: "owner_profile",
          resourceId: profile.id,
          metadata: { previousStatus: profile.verificationStatus },
        },
      });

      const updated = await tx.ownerProfile.findUnique({
        where: { id: profile.id },
        include: { verificationRecords: { orderBy: { createdAt: "desc" }, take: 10 } },
      });
      if (!updated) throw new NotFoundException("Owner profile not found.");
      return updated;
    });
  }

  pending() {
    return this.prisma.ownerProfile.findMany({
      where: { verificationStatus: { in: ["PENDING", "NEEDS_INFORMATION"] } },
      orderBy: { createdAt: "asc" },
      include: {
        user: { select: { id: true, displayName: true, email: true, phone: true } },
        verificationRecords: { orderBy: { createdAt: "desc" }, take: 5 },
      },
    });
  }

  async review(
    actor: AuthenticatedActor,
    ownerProfileId: string,
    decision: "APPROVED" | "REJECTED" | "NEEDS_INFORMATION",
    note: string,
  ) {
    const profile = await this.prisma.ownerProfile.findUnique({ where: { id: ownerProfileId } });
    if (!profile) throw new NotFoundException("Owner profile not found.");
    if (profile.verificationStatus === "APPROVED" || profile.verificationStatus === "REJECTED") {
      throw new ConflictException(
        "This owner application is already finalized. Submit a new verification record to re-review.",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ownerProfile.update({
        where: { id: ownerProfileId },
        data: {
          verificationStatus: decision,
          verificationNote: note,
          verifiedAt: decision === "APPROVED" ? new Date() : null,
          verificationRecords: {
            create: {
              status: decision,
              reviewedById: actor.id,
              reviewNote: note,
              reviewedAt: new Date(),
            },
          },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `owner.verification_${decision.toLowerCase()}`,
          resource: "owner_profile",
          resourceId: ownerProfileId,
          metadata: { note },
        },
      });
      return updated;
    });
  }
}
