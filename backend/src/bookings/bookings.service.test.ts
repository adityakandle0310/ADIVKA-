import { ConflictException, ForbiddenException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingsService } from "./bookings.service.js";

const owner = { id: "owner-user", role: "OWNER" as const, ownerProfileId: "owner-profile" };
const otherOwner = { id: "other-owner", role: "OWNER" as const, ownerProfileId: "other-profile" };
const now = new Date("2026-12-16T10:00:00.000Z");

function makeBooking() {
  return {
    id: "booking-1",
    reference: "ADV-2026-ABC12345",
    mode: "OWNER_APPROVAL",
    status: "PENDING_OWNER_APPROVAL",
    guestId: "guest-1",
    propertyId: "property-1",
    checkIn: new Date("2027-01-05T00:00:00.000Z"),
    checkOut: new Date("2027-01-07T00:00:00.000Z"),
    guestCount: 2,
    roomCount: 1,
    currency: "INR",
    subtotalMinor: 250_000n,
    commissionMinor: 25_000n,
    totalMinor: 250_000n,
    approvalDeadline: new Date(now.getTime() + 2 * 60 * 60 * 1_000),
    paymentDeadline: null as Date | null,
    property: {
      id: "property-1",
      title: "Garden House",
      ownerProfile: { id: "owner-profile", userId: owner.id },
    },
    hold: {
      id: "hold-1",
      status: "ACTIVE",
      expiresAt: new Date(now.getTime() + 2 * 60 * 60 * 1_000),
      lines: [{ roomTypeId: "room-1", date: new Date("2027-01-05T00:00:00.000Z"), units: 1 }],
    },
    payment: null,
    statusHistory: [],
    lines: [],
  };
}

function makeHarness(booking = makeBooking()) {
  const tx = {
    booking: {
      findUnique: vi.fn().mockResolvedValue(booking),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    inventoryHold: {
      findUnique: vi.fn().mockResolvedValue(booking.hold),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockResolvedValue({}),
    },
    inventoryDay: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    payment: { create: vi.fn().mockResolvedValue({ id: "payment-1" }) },
    bookingStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
  };
  return { service: new BookingsService(prisma as never, {} as never), prisma, tx };
}

afterEach(() => vi.useRealTimers());

describe("owner-approval booking decisions", () => {
  it("approves once, keeps inventory held, and creates an exact 15-minute payment window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const h = makeHarness();

    const result = await h.service.approveOwnerRequest(owner, "booking-1");

    expect(result).toMatchObject({ status: "PAYMENT_PENDING", reference: "ADV-2026-ABC12345" });
    expect(new Date(result.paymentDeadline as Date).getTime() - now.getTime()).toBe(
      15 * 60 * 1_000,
    );
    expect(h.tx.inventoryHold.updateMany).toHaveBeenCalledWith({
      where: { id: "hold-1", status: "ACTIVE", expiresAt: { gt: now } },
      data: { expiresAt: new Date(now.getTime() + 15 * 60 * 1_000) },
    });
    expect(h.tx.payment.create).toHaveBeenCalledWith({
      data: { bookingId: "booking-1", amountMinor: 250_000n, currency: "INR", status: "CREATED" },
    });
    expect(h.tx.inventoryDay.updateMany).not.toHaveBeenCalled();
    expect(h.tx.bookingStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: "PENDING_OWNER_APPROVAL",
        toStatus: "PAYMENT_PENDING",
        actorId: owner.id,
      }),
    });
    expect(h.tx.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          recipientId: "guest-1",
          type: "OWNER_APPROVAL_APPROVED",
          payload: expect.objectContaining({ paymentDeadline: expect.any(String) }),
        }),
      ],
      skipDuplicates: true,
    });
  });

  it("does not extend the payment deadline when the same owner retries approval", async () => {
    const approved = makeBooking();
    approved.status = "PAYMENT_PENDING";
    approved.paymentDeadline = new Date(now.getTime() + 15 * 60 * 1_000);
    approved.payment = { id: "payment-1", status: "CREATED" } as never;
    approved.statusHistory = [
      {
        actorId: owner.id,
        toStatus: "PAYMENT_PENDING",
        reason: "Owner approved booking request.",
      },
    ] as never;
    const h = makeHarness(approved);

    await expect(h.service.approveOwnerRequest(owner, "booking-1")).resolves.toMatchObject({
      status: "PAYMENT_PENDING",
      paymentDeadline: approved.paymentDeadline,
    });
    expect(h.tx.payment.create).not.toHaveBeenCalled();
    expect(h.tx.inventoryHold.updateMany).not.toHaveBeenCalled();
  });

  it("rejects the request and releases every held unit once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const h = makeHarness();

    await expect(h.service.rejectOwnerRequest(owner, "booking-1")).resolves.toMatchObject({
      status: "REJECTED",
    });
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledWith({
      where: {
        roomTypeId: "room-1",
        date: new Date("2027-01-05T00:00:00.000Z"),
        heldUnits: { gte: 1 },
      },
      data: { heldUnits: { decrement: 1 }, version: { increment: 1 } },
    });
    expect(h.tx.inventoryHold.update).toHaveBeenCalledWith({
      where: { id: "hold-1" },
      data: { status: "RELEASED" },
    });
    expect(h.tx.payment.create).not.toHaveBeenCalled();
    expect(h.tx.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ type: "OWNER_APPROVAL_REJECTED", recipientId: "guest-1" })],
      skipDuplicates: true,
    });
  });

  it("rejects actions from another owner and actions at the exact deadline", async () => {
    const unauthorized = makeHarness();
    await expect(unauthorized.service.approveOwnerRequest(otherOwner, "booking-1")).rejects.toThrow(
      ForbiddenException,
    );
    expect(unauthorized.tx.payment.create).not.toHaveBeenCalled();

    vi.useFakeTimers();
    vi.setSystemTime(now);
    const expired = makeBooking();
    expired.approvalDeadline = now;
    expired.hold.expiresAt = now;
    const atDeadline = makeHarness(expired);
    await expect(atDeadline.service.approveOwnerRequest(owner, "booking-1")).rejects.toThrow(
      ConflictException,
    );
    expect(atDeadline.tx.payment.create).not.toHaveBeenCalled();
    expect(atDeadline.tx.inventoryHold.updateMany).not.toHaveBeenCalled();
  });

  it("allows an administrator to decide a pending request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const h = makeHarness();

    await expect(
      h.service.approveOwnerRequest(
        { id: "admin-user", role: "ADMIN", ownerProfileId: null },
        "booking-1",
      ),
    ).resolves.toMatchObject({ status: "PAYMENT_PENDING" });
    expect(h.tx.payment.create).toHaveBeenCalledTimes(1);
  });
});
