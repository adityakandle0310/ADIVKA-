import { describe, expect, it, vi } from "vitest";
import { expireDueBookingHolds } from "./booking-expiry.js";

const now = new Date("2026-12-16T12:00:00.000Z");

function makeHarness(
  options: {
    mode?: string;
    status?: string;
    paymentStatus?: string | null;
    deadline?: Date | null;
    holdExpiresAt?: Date;
    returnStaleCandidate?: boolean;
  } = {},
) {
  const booking = {
    id: "booking-1",
    reference: "ADV-2026-ABC12345",
    mode: options.mode ?? "OWNER_APPROVAL",
    status: options.status ?? "PENDING_OWNER_APPROVAL",
    guestId: "guest-1",
    checkIn: new Date("2027-01-05T00:00:00.000Z"),
    checkOut: new Date("2027-01-07T00:00:00.000Z"),
    currency: "INR",
    totalMinor: 250_000n,
    approvalDeadline: options.status === "PAYMENT_PENDING" ? null : (options.deadline ?? now),
    paymentDeadline: options.status === "PAYMENT_PENDING" ? (options.deadline ?? now) : null,
    payment: options.paymentStatus ? { id: "payment-1", status: options.paymentStatus } : null,
    property: { title: "Garden House", ownerProfile: { userId: "owner-1" } },
  };
  const hold = {
    id: "hold-1",
    status: "ACTIVE",
    expiresAt: options.holdExpiresAt ?? now,
    booking,
    lines: [{ roomTypeId: "room-1", date: new Date("2027-01-05T00:00:00.000Z"), units: 1 }],
  };
  let heldUnits = 1;
  const tx = {
    inventoryHold: {
      findUnique: vi.fn().mockResolvedValue(hold),
      updateMany: vi.fn(async () => {
        if (hold.status !== "ACTIVE") return { count: 0 };
        hold.status = "EXPIRED";
        return { count: 1 };
      }),
    },
    inventoryDay: {
      updateMany: vi.fn(async () => {
        heldUnits -= 1;
        return { count: 1 };
      }),
    },
    booking: {
      updateMany: vi.fn(async ({ data }: { data: { status: string } }) => {
        booking.status = data.status;
        return { count: 1 };
      }),
    },
    payment: {
      updateMany: vi.fn(async ({ data }: { data: { status: string } }) => {
        if (booking.payment) booking.payment.status = data.status;
        return { count: 1 };
      }),
    },
    bookingStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    inventoryHold: {
      findMany: vi.fn(async () => {
        if (hold.status !== "ACTIVE") return [];
        if (options.returnStaleCandidate || hold.expiresAt <= now) return [{ id: hold.id }];
        return [];
      }),
    },
    $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
  };
  return { prisma, tx, hold, booking, getHeldUnits: () => heldUnits };
}

describe("booking expiry worker", () => {
  it("expires an owner request at the exact two-hour cutoff and releases inventory once", async () => {
    const h = makeHarness({ deadline: now, holdExpiresAt: now });

    const first = await expireDueBookingHolds(h.prisma as never, now);
    const retry = await expireDueBookingHolds(h.prisma as never, new Date(now.getTime() + 5_000));

    expect(first).toEqual({ ownerApprovalExpired: 1, paymentWindowExpired: 0 });
    expect(retry).toEqual({ ownerApprovalExpired: 0, paymentWindowExpired: 0 });
    expect(h.booking.status).toBe("EXPIRED");
    expect(h.hold.status).toBe("EXPIRED");
    expect(h.getHeldUnits()).toBe(0);
    expect(h.tx.inventoryDay.updateMany).toHaveBeenCalledTimes(1);
    expect(h.tx.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ type: "OWNER_APPROVAL_EXPIRED", recipientId: "guest-1" })],
      skipDuplicates: true,
    });
  });

  it("expires the payment state and hold at the exact fifteen-minute cutoff", async () => {
    const h = makeHarness({
      mode: "OWNER_APPROVAL",
      status: "PAYMENT_PENDING",
      paymentStatus: "CREATED",
      deadline: now,
      holdExpiresAt: now,
    });

    const result = await expireDueBookingHolds(h.prisma as never, now);

    expect(result).toEqual({ ownerApprovalExpired: 0, paymentWindowExpired: 1 });
    expect(h.booking.status).toBe("EXPIRED");
    expect(h.hold.status).toBe("EXPIRED");
    expect(h.getHeldUnits()).toBe(0);
    expect(h.tx.payment.updateMany).toHaveBeenCalledWith({
      where: { id: "payment-1", status: { in: ["CREATED", "FAILED"] } },
      data: { status: "EXPIRED" },
    });
    expect(h.tx.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ type: "PAYMENT_WINDOW_EXPIRED", recipientId: "guest-1" })],
      skipDuplicates: true,
    });
  });

  it("routes an authorized or captured payment at expiry to review without confirming", async () => {
    const captured = makeHarness({
      status: "PAYMENT_PENDING",
      paymentStatus: "CAPTURED",
      deadline: now,
      holdExpiresAt: now,
    });
    await expireDueBookingHolds(captured.prisma as never, now);
    expect(captured.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
    expect(captured.booking.payment?.status).toBe("CAPTURED");
    expect(captured.getHeldUnits()).toBe(0);

    const authorized = makeHarness({
      status: "PAYMENT_PENDING",
      paymentStatus: "AUTHORIZED",
      deadline: now,
      holdExpiresAt: now,
    });
    await expireDueBookingHolds(authorized.prisma as never, now);
    expect(authorized.booking.status).toBe("PAYMENT_REVIEW_REQUIRED");
    expect(authorized.booking.payment?.status).toBe("REVIEW_REQUIRED");
  });

  it("rechecks the current hold so a delayed stale job cannot expire a live booking", async () => {
    const h = makeHarness({
      deadline: new Date(now.getTime() + 60_000),
      holdExpiresAt: new Date(now.getTime() + 60_000),
      returnStaleCandidate: true,
    });

    const result = await expireDueBookingHolds(h.prisma as never, now);

    expect(result).toEqual({ ownerApprovalExpired: 0, paymentWindowExpired: 0 });
    expect(h.booking.status).toBe("PENDING_OWNER_APPROVAL");
    expect(h.hold.status).toBe("ACTIVE");
    expect(h.getHeldUnits()).toBe(1);
    expect(h.tx.inventoryDay.updateMany).not.toHaveBeenCalled();
  });
});
