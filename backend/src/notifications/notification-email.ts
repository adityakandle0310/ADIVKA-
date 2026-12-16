export interface BookingNotificationPayload {
  reference: string;
  propertyTitle: string;
  checkIn: string;
  checkOut: string;
  totalMinor: string;
  currency: string;
  recipientRole: "GUEST" | "OWNER";
}

function value(payload: Record<string, unknown>, key: string): string {
  const item = payload[key];
  return typeof item === "string" ? item : "";
}

function formatMoney(minor: string, currency: string): string {
  if (!/^\d+$/.test(minor)) return "the listed room subtotal";
  const amount = Number(BigInt(minor)) / 100;
  if (!Number.isFinite(amount)) return "the listed room subtotal";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: /^[A-Z]{3}$/.test(currency) ? currency : "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function notificationEmail(
  type: string,
  rawPayload: unknown,
): { subject: string; text: string } | null {
  if (typeof rawPayload !== "object" || rawPayload === null || Array.isArray(rawPayload))
    return null;
  const payload = rawPayload as Record<string, unknown>;
  const role = value(payload, "recipientRole");
  const reference = value(payload, "reference") || value(payload, "bookingReference");
  const title = value(payload, "propertyTitle") || "your ADIVKA stay";
  const checkIn = value(payload, "checkIn");
  const checkOut = value(payload, "checkOut");
  const total = formatMoney(value(payload, "totalMinor"), value(payload, "currency"));
  const bookingLine = `Booking ${reference} · ${title} · ${checkIn} to ${checkOut}`;

  switch (type) {
    case "BOOKING_CREATED":
      return role === "OWNER"
        ? {
            subject: `Guest checkout started · ${reference}`,
            text: `${bookingLine}\nA guest has started checkout for ${total}. Payment is still pending, so this is not a confirmed reservation.`,
          }
        : {
            subject: `Complete checkout · ${reference}`,
            text: `${bookingLine}\nThe room subtotal is ${total}. Complete payment before the temporary inventory hold expires. This booking is not confirmed yet.`,
          };
    case "BOOKING_CONFIRMED":
      return {
        subject: `Booking confirmed · ${reference}`,
        text: `${bookingLine}\nThe captured payment was verified and the booking is confirmed. Room subtotal: ${total}.`,
      };
    case "BOOKING_CANCELLED":
      return {
        subject: `Booking cancelled · ${reference}`,
        text: `${bookingLine}\nThe unpaid booking was cancelled and its temporary inventory hold was released.`,
      };
    case "BOOKING_EXPIRED":
      return {
        subject: `Checkout expired · ${reference}`,
        text: `${bookingLine}\nThe temporary inventory hold expired before payment was confirmed. Check the current availability before starting a new booking.`,
      };
    case "PAYMENT_FAILED":
      return {
        subject: `Payment not completed · ${reference}`,
        text: `${bookingLine}\nRazorpay did not confirm this payment. The booking is still awaiting payment and is not confirmed. You can retry while the temporary inventory hold is active.`,
      };
    case "PAYMENT_REFUND_UPDATED": {
      const refundStatus = value(payload, "status");
      const amount = formatMoney(value(payload, "amountMinor"), value(payload, "currency"));
      if (refundStatus === "PROCESSED")
        return {
          subject: `Refund processed · ${reference}`,
          text: `${bookingLine}\nRazorpay confirmed a refund of ${amount}. The booking record remains available in My stays.`,
        };
      if (refundStatus === "FAILED")
        return {
          subject: `Refund update · ${reference}`,
          text: `${bookingLine}\nRazorpay could not process the refund of ${amount}. ADIVKA support is reviewing the payment status.`,
        };
      return {
        subject: `Refund requested · ${reference}`,
        text: `${bookingLine}\nA refund of ${amount} was submitted to Razorpay. We will update you when the provider confirms its final status.`,
      };
    }
    case "OWNER_APPROVAL_REQUESTED":
      return role === "OWNER"
        ? {
            subject: `Booking request · ${reference}`,
            text: `${bookingLine}\nA guest is requesting this stay. Review and respond within two hours, by ${value(payload, "approvalDeadline")}. The room is temporarily reserved and no payment has been collected.`,
          }
        : {
            subject: `Request sent to the host · ${reference}`,
            text: `${bookingLine}\nYour request is awaiting the host's decision for up to two hours, until ${value(payload, "approvalDeadline")}. The room is temporarily reserved. You will only be asked to pay if the host approves; this is not a confirmed booking.`,
          };
    case "OWNER_APPROVAL_APPROVED":
      return {
        subject: `Your stay was approved · ${reference}`,
        text: `${bookingLine}\nThe host approved your request. Complete payment by ${value(payload, "paymentDeadline")} (within 15 minutes) to confirm the booking. Amount due: ${total}.`,
      };
    case "OWNER_APPROVAL_REJECTED":
      return {
        subject: `Booking request declined · ${reference}`,
        text: `${bookingLine}\nThe host declined your request. The temporary inventory reservation was released. No payment was collected.`,
      };
    case "OWNER_APPROVAL_EXPIRED":
      return {
        subject: `Booking request expired · ${reference}`,
        text: `${bookingLine}\nThe host did not respond within two hours. The request expired and the temporary inventory reservation was released. No payment was collected.`,
      };
    case "PAYMENT_WINDOW_EXPIRED":
      return {
        subject: `Payment window expired · ${reference}`,
        text: `${bookingLine}\nThe 15-minute payment window ended and the temporary inventory reservation was released. The booking was not confirmed. Check My stays for the current payment status before retrying.`,
      };
    default:
      return null;
  }
}
