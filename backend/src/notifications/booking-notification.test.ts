import { describe, expect, it } from "vitest";
import { bookingNotificationRecipients } from "./booking-notification.js";
import { notificationEmail } from "./notification-email.js";

describe("booking notifications", () => {
  const booking = {
    bookingId: "booking-1",
    type: "BOOKING_CREATED" as const,
    guestId: "guest-1",
    ownerUserId: "owner-1",
    reference: "ADV-2030-ABC12345",
    propertyTitle: "Garden House",
    checkIn: "2030-01-02",
    checkOut: "2030-01-04",
    totalMinor: "125000",
    currency: "INR",
  };

  it("creates idempotent guest and owner records with role-specific payloads", () => {
    const rows = bookingNotificationRecipients(booking);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      recipientId: "guest-1",
      idempotencyKey: "booking-1:BOOKING_CREATED:guest-1",
      payload: { recipientRole: "GUEST", propertyTitle: "Garden House" },
    });
    expect(rows[1]).toMatchObject({
      recipientId: "owner-1",
      idempotencyKey: "booking-1:BOOKING_CREATED:owner-1",
      payload: { recipientRole: "OWNER" },
    });
  });

  it("keeps the owner informed that initial checkout has not confirmed payment", () => {
    const owner = notificationEmail("BOOKING_CREATED", {
      reference: booking.reference,
      propertyTitle: booking.propertyTitle,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      totalMinor: booking.totalMinor,
      currency: booking.currency,
      recipientRole: "OWNER",
    });

    expect(owner?.text).toContain("Payment is still pending");
    expect(owner?.text).toContain("not a confirmed reservation");
  });

  it("formats confirmed booking emails and declines unsupported event types", () => {
    const confirmed = notificationEmail("BOOKING_CONFIRMED", {
      reference: booking.reference,
      propertyTitle: booking.propertyTitle,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      totalMinor: booking.totalMinor,
      currency: booking.currency,
      recipientRole: "GUEST",
    });

    expect(confirmed?.subject).toContain("Booking confirmed");
    expect(confirmed?.text).toContain("₹1,250");
    expect(notificationEmail("UNKNOWN_EVENT", {})).toBeNull();
  });

  it("tells guests when payment fails without implying the booking is confirmed", () => {
    const failed = notificationEmail("PAYMENT_FAILED", {
      reference: booking.reference,
      propertyTitle: booking.propertyTitle,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      totalMinor: booking.totalMinor,
      currency: booking.currency,
      recipientRole: "GUEST",
    });

    expect(failed?.subject).toContain("Payment not completed");
    expect(failed?.text).toContain("not confirmed");
    expect(failed?.text).toContain("retry");
  });

  it("reports refund progress without changing the booking outcome", () => {
    const refund = notificationEmail("PAYMENT_REFUND_UPDATED", {
      bookingReference: booking.reference,
      propertyTitle: booking.propertyTitle,
      amountMinor: "50000",
      currency: "INR",
      status: "PROCESSED",
    });
    expect(refund?.subject).toContain("Refund processed");
    expect(refund?.text).toContain("Razorpay confirmed a refund of ₹500");
  });
});
